// Checks the video link signer (lib/video/r2.ts) without any account or network.
//
//   npx tsx scripts/r2-presign-test.ts
//
// Case 1 is the worked example from the AWS S3 documentation ("Authenticating Requests: Using
// Query Parameters"), so a pass means the signature algorithm is byte-for-byte correct. The other
// cases cover what R2 adds: the account host, the bucket in the path, and keys with spaces.

import { presign, signedR2Url } from '../lib/video/r2'

let failed = 0
function check(name: string, ok: boolean, detail = '') {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`)
    if (!ok) failed++
}

// 1. AWS documentation example.
const aws = presign({
    method: 'GET',
    host: 'examplebucket.s3.amazonaws.com',
    path: '/test.txt',
    accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
    secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    region: 'us-east-1',
    expiresSeconds: 86400,
    now: new Date('2013-05-24T00:00:00Z'),
})
const expectedSig = 'aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404'
check('matches the AWS documented signature', aws.endsWith(`X-Amz-Signature=${expectedSig}`), aws)

// 2. R2 shape: account host, bucket first in the path, region "auto".
const config = { accountId: 'acc123', accessKeyId: 'AK', secretAccessKey: 'SK', bucket: 'lesson-videos' }
const r2 = signedR2Url('python-60/rana-04.mp4', { config, expiresSeconds: 600 })!
const url = new URL(r2)
check('uses the account R2 host', url.host === 'acc123.r2.cloudflarestorage.com', url.host)
check('puts the bucket before the key', url.pathname === '/lesson-videos/python-60/rana-04.mp4', url.pathname)
check('scopes to region auto', (url.searchParams.get('X-Amz-Credential') ?? '').includes('/auto/s3/aws4_request'))
check('expiry is the one asked for', url.searchParams.get('X-Amz-Expires') === '600')
check('never puts the secret in the link', !r2.includes('SK&') && !r2.includes('=SK'))

// 3. Keys with spaces are encoded once, not twice.
const spaced = signedR2Url('python 60/rana 1.mp4', { config })!
check('encodes spaces in keys as %20', new URL(spaced).pathname === '/lesson-videos/python%2060/rana%201.mp4', spaced)

// 4. Missing settings mean "no video", not a crash.
const saved = { ...process.env }
delete process.env.R2_ACCESS_KEY_ID
check('returns null when R2 is not configured', signedR2Url('x.mp4') === null)
process.env = saved

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed')
process.exit(failed ? 1 : 0)
