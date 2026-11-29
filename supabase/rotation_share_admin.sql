-- Run after admin_panel.sql and rotation_share_codes.sql.
-- No table DELETE permission is granted to browsers, including signed-in admins.
begin;

create or replace function public.delete_rotation_share(p_short_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    normalized_code text := upper(trim(coalesce(p_short_code, '')));
    deleted_share public.rotation_share_codes%rowtype;
begin
    if auth.uid() is null or public.is_app_admin() is not true then
        raise exception 'Admin access required' using errcode = '42501';
    end if;
    if normalized_code !~ '^[A-Z0-9]{6}$' then
        raise exception 'Invalid short share code' using errcode = '22023';
    end if;

    -- rotation_share_engagement (when installed) is removed by its ON DELETE CASCADE.
    delete from public.rotation_share_codes as share
    where share.short_code = normalized_code
        and share.share_type in ('rotation', 'simulation')
    returning share.* into deleted_share;

    if not found then
        raise exception 'Share code not found' using errcode = 'P0002';
    end if;

    -- Prevent approved legacy imports from recreating the deleted publication.
    if deleted_share.payload_hash like 'legacy-community:%'
        and to_regclass('public.community_rotations') is not null then
        update public.community_rotations
        set is_hidden = true, is_public = false
        where 'legacy-community:' || id::text = deleted_share.payload_hash;
    end if;

    return jsonb_build_object('deleted', true, 'short_code', deleted_share.short_code);
end;
$$;

revoke all on function public.delete_rotation_share(text) from public, anon, authenticated;
grant execute on function public.delete_rotation_share(text) to authenticated;

comment on function public.delete_rotation_share(text) is
    'Permanently delete a published rotation or simulation after checking the current authenticated admin.';

commit;
