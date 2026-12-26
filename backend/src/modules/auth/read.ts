// One implicit transaction. The materialized identity sets local context before
// the correlated row lock. Never return the context values to the caller.
// FOR SHARE allows readers to overlap but conflicts with logout and touches.
// projection is internal SQL only. All request values use bind parameters.
export function readSql(
  preferences: boolean,
  refresh = false,
  projection = "",
  profile = false,
) {
  // A due read starts a new statement and rechecks identity under an
  // exclusive lock. Concurrent refreshes see the winner's new last_seen.
  const touch = refresh
    ? `, touched AS (
    UPDATE sessions SET last_seen = now()
    WHERE id = (
      SELECT sid FROM live
      WHERE role_name = ANY($2::text[])
        AND last_seen < now() - interval '1 minute'
    )
    RETURNING id
  )`
    : "";
  return `
    WITH read_identity AS MATERIALIZED (
      SELECT ${profile ? "clock_timestamp() AS identity_at," : ""} i.sid, i.uid, i.member, i.workspace, i.role_name,
             i.email, i.display_name, i.choices,
             set_config('orbis.workspace', i.workspace::text, true),
             set_config('orbis.member', i.member::text, true),
             set_config('orbis.digest', encode($1::bytea,'hex'), true)
      FROM session_identity($1::bytea) i
    ), locked AS MATERIALIZED (
      SELECT ${profile ? "i.identity_at, clock_timestamp() AS locked_at," : ""} i.sid, i.uid, i.member, i.workspace, i.role_name, i.email,
             i.display_name, i.choices, s.last_seen, s.expires_at, s.revoked_at
      FROM read_identity i
      CROSS JOIN LATERAL (
        SELECT last_seen, expires_at, revoked_at FROM sessions
        WHERE id = i.sid AND member_id = i.member AND workspace_id = i.workspace
          AND token_digest = $1::bytea
        FOR ${refresh ? "UPDATE" : "SHARE"}
      ) s
    ), live AS MATERIALIZED (
      SELECT * FROM locked
      WHERE revoked_at IS NULL AND expires_at > clock_timestamp()
        AND last_seen > clock_timestamp() - interval '30 minutes'
    )${touch}
    SELECT ${profile ? "extract(epoch FROM l.identity_at - statement_timestamp())*1000 AS identity_ms, extract(epoch FROM l.locked_at - l.identity_at)*1000 AS lock_ms," : ""} l.uid, l.workspace, l.role_name, l.email, l.display_name, l.choices,
           (l.last_seen >= now() - interval '1 minute'
            ${refresh ? "OR EXISTS (SELECT FROM touched WHERE id = l.sid)" : ""}) AS recent
           ${
             preferences
               ? `, (SELECT json_build_object(
             'version', version, 'motion', motion, 'date_format', date_format,
             'collapsed', collapsed, 'high', high, 'completion', completion)
             FROM user_preferences
             WHERE workspace_id = l.workspace AND member_id = l.member) AS prefs`
               : ""
           }
    ${projection ? ", l.member, " + projection : ""}
    FROM live l`;
}
