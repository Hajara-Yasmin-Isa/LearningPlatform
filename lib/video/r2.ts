import { createHash, createHmac } from 'crypto'

// Server only: import this from server components, route handlers and scripts, never from a
// 'use client' file. (The secret is not NEXT_PUBLIC_, so it would be undefined in a browser.)
//
// Short-lived links to objects in the private Cloudflare R2 bucket that holds lesson videos.
//
// R2 speaks the S3 API, so a link is an AWS Signature Version 4 "presigned URL": anyone holding
// it can GET (or PUT) that one object until it expires, and nobody can without it. Signing
// happens here on the server with the R2 secret, which never reaches the browser.
//
// Settings (in .env.local / Vercel, never in git):
//   R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY  from an R2 API token with read access to the bucket
//   R2_BUCKET                               the bucket name
//   R2_ACCOUNT_ID                           optional; defaults to CLOUDFLARE_ACCOUNT_ID

export interface R2Config {
    accountId: string
    accessKeyId: string
    secretAccessKey: string
    bucket: string
}

export function r2Config(): R2Config | null {
    const accountId = process.env.R2_ACCOUNT_ID || process.env.CLOUDFLARE_ACCOUNT_ID
    const accessKeyId = process.env.R2_ACCESS_KEY_ID
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY
    const bucket = process.env.R2_BUCKET
    if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null
    return { accountId, accessKeyId, secretAccessKey, bucket }
}

// RFC 3986 encoding, as SigV4 requires (encodeURIComponent leaves !'()* alone).
function encode(value: string): string {
    return encodeURIComponent(value).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
}

function hmac(key: Buffer | string, data: string): Buffer {
    return createHmac('sha256', key).update(data, 'utf8').digest()
}

export interface PresignInput {
    method: 'GET' | 'PUT'
    host: string
    /** Path starting with '/', unencoded, e.g. '/bucket/python-60/rana-04.mp4'. */
    path: string
    accessKeyId: string
    secretAccessKey: string
    region: string
    expiresSeconds: number
    now?: Date
}

/** Generic SigV4 query-string presigning for S3-compatible storage. */
export function presign(input: PresignInput): string {
    const now = input.now ?? new Date()
    const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '') // YYYYMMDDTHHMMSSZ
    const dateStamp = amzDate.slice(0, 8)
    const scope = `${dateStamp}/${input.region}/s3/aws4_request`

    const canonicalUri = input.path.split('/').map(encode).join('/')
    const params: Record<string, string> = {
        'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
        'X-Amz-Credential': `${input.accessKeyId}/${scope}`,
        'X-Amz-Date': amzDate,
        'X-Amz-Expires': String(input.expiresSeconds),
        'X-Amz-SignedHeaders': 'host',
    }
    const canonicalQuery = Object.keys(params)
        .sort()
        .map((k) => `${encode(k)}=${encode(params[k])}`)
        .join('&')

    const canonicalRequest = [
        input.method,
        canonicalUri,
        canonicalQuery,
        `host:${input.host}\n`,
        'host',
        'UNSIGNED-PAYLOAD',
    ].join('\n')

    const stringToSign = [
        'AWS4-HMAC-SHA256',
        amzDate,
        scope,
        createHash('sha256').update(canonicalRequest, 'utf8').digest('hex'),
    ].join('\n')

    const kDate = hmac('AWS4' + input.secretAccessKey, dateStamp)
    const kRegion = hmac(kDate, input.region)
    const kService = hmac(kRegion, 's3')
    const kSigning = hmac(kService, 'aws4_request')
    const signature = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex')

    return `https://${input.host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`
}

/** A link to one object in the video bucket, valid for `expiresSeconds`. */
export function signedR2Url(
    key: string,
    options: { method?: 'GET' | 'PUT'; expiresSeconds?: number; config?: R2Config } = {}
): string | null {
    const config = options.config ?? r2Config()
    if (!config) return null
    return presign({
        method: options.method ?? 'GET',
        host: `${config.accountId}.r2.cloudflarestorage.com`,
        path: `/${config.bucket}/${key.replace(/^\/+/, '')}`,
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
        region: 'auto',
        expiresSeconds: options.expiresSeconds ?? 6 * 60 * 60,
    })
}
