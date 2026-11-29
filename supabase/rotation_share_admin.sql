-- Run after admin_panel.sql and rotation_share_codes.sql.
-- No table DELETE permission is granted to browsers, including signed-in admins.
begin;

-- An owner edit changes payload_hash. Keep import provenance separately and
-- preserve it even when the original payload, title or team is replaced.
alter table public.rotation_share_codes
    add column if not exists legacy_rotation_id uuid;

create or replace function public.preserve_rotation_share_legacy_source()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
    legacy_marker text;
begin
    if tg_op = 'UPDATE' then
        if old.legacy_rotation_id is not null then
            new.legacy_rotation_id := old.legacy_rotation_id;
        end if;
        legacy_marker := old.payload_hash;
    end if;
    if new.legacy_rotation_id is null then
        if coalesce(legacy_marker, '') !~ '^legacy-community:[0-9a-fA-F-]{36}$' then
            legacy_marker := new.payload_hash;
        end if;
        if coalesce(legacy_marker, '') ~ '^legacy-community:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
            new.legacy_rotation_id := substr(legacy_marker, length('legacy-community:') + 1)::uuid;
        end if;
    end if;
    if new.legacy_rotation_id is not null then
        -- Older import migrations still use this marker to avoid duplicates.
        new.payload_hash := 'legacy-community:' || new.legacy_rotation_id::text;
    end if;
    return new;
end;
$$;

revoke all on function public.preserve_rotation_share_legacy_source() from public, anon, authenticated;
drop trigger if exists preserve_rotation_share_legacy_source on public.rotation_share_codes;
create trigger preserve_rotation_share_legacy_source
    before insert or update on public.rotation_share_codes
    for each row execute function public.preserve_rotation_share_legacy_source();

-- Backfill intact markers through the same trigger used by future imports.
update public.rotation_share_codes
set legacy_rotation_id = legacy_rotation_id
where legacy_rotation_id is null
    and payload_hash ~ '^legacy-community:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';

-- Recover imports edited before this migration using the importer's deterministic
-- code plus its unchanged creator and creation time. Only unambiguous matches
-- are accepted; ordinary new publications are never matched by payload alone.
do $$
begin
    if to_regclass('public.community_rotations') is null then
        return;
    end if;
    update public.rotation_share_codes as share
    set legacy_rotation_id = source.legacy_id
    from (
        select imported.id as share_id, min(legacy.id::text)::uuid as legacy_id
        from public.rotation_share_codes as imported
        join public.community_rotations as legacy
            on legacy.game = 'arknights_endfield'
            and imported.created_by is not distinct from legacy.submitted_by
            and imported.created_at = legacy.created_at
        where imported.legacy_rotation_id is null
            and exists (
                select 1 from generate_series(0, 99) as attempts(attempt)
                where imported.short_code = upper(substr(md5(
                    'legacy-community:' || legacy.id::text || ':' || attempts.attempt::text
                ), 1, 6))
            )
        group by imported.id
        having count(*) = 1
    ) as source
    where share.id = source.share_id;
end;
$$;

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
    if deleted_share.legacy_rotation_id is not null
        and to_regclass('public.community_rotations') is not null then
        update public.community_rotations
        set is_hidden = true, is_public = false
        where id = deleted_share.legacy_rotation_id;
    end if;

    return jsonb_build_object('deleted', true, 'short_code', deleted_share.short_code);
end;
$$;

revoke all on function public.delete_rotation_share(text) from public, anon, authenticated;
grant execute on function public.delete_rotation_share(text) to authenticated;

comment on function public.delete_rotation_share(text) is
    'Permanently delete a published rotation or simulation after checking the current authenticated admin.';

commit;
