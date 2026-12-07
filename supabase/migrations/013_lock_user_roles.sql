-- Migration 013: signed-in users can no longer change their own role
--
-- The problem (found by Diego while testing A3.1):
--   002's users_update_policy only checks that the row is yours. RLS policies cannot limit
--   which columns change, so any signed-in user could run
--     update users set role = 'admin' where id = <their id>
--   from the browser with the public anon key, and every "admins can ..." policy in 010
--   would then let them in. A second path: users_delete_policy + users_insert_policy let a
--   user delete their own row and insert it again with any role.
--
-- The fix:
--   1. Signed-in users may UPDATE only the name column. That is the only column the app
--      writes (lib/supabase/profile.ts, updateUserProfile). Column privileges are checked
--      before RLS, so changing role, username or id is refused with "permission denied".
--      users_update_policy stays: it still limits the name change to your own row.
--   2. No INSERT or DELETE from the API. Rows are created only by handle_new_user()
--      (SECURITY DEFINER, always role 'student'); deleting an account goes through
--      Supabase Auth, and the row follows via ON DELETE CASCADE.
--
-- Who can still change roles: the Supabase dashboard / SQL editor (postgres and
-- service_role are not affected by these grants). If the app later needs role changes
-- (an admin screen, or choosing "instructor" at sign-up), add a SECURITY DEFINER function
-- that checks the caller, like create_regular_class in 012. Do not re-grant UPDATE (role).

REVOKE INSERT, UPDATE, DELETE ON public.users FROM anon, authenticated;
GRANT UPDATE (name) ON public.users TO authenticated;

DROP POLICY IF EXISTS "users_insert_policy" ON public.users;
DROP POLICY IF EXISTS "users_delete_policy" ON public.users;
