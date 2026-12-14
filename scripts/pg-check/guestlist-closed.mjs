// Runs the REAL migration chain (0001..0063) in an in-process Postgres (PGlite) and checks
// the guest-list-closed-weekday rule end to end: new sign-ups are refused, and everyone
// already on the list (pass page, scan, door check-in, crew view, staff edit) is untouched.
//
//   npm i --no-save @electric-sql/pglite
//   node scripts/pg-check/guestlist-closed.mjs            # from the repo root
//
// Not part of `npm test` (needs the extra package). Stubs auth/storage/cron and skips the
// three university/off-campus migrations (0056-0058: tables that only exist in prod). It
// applies supabase/post-merge/guestlist_closed_days_afterdark.sql itself.
import { PGlite } from '@electric-sql/pglite'
import { citext } from '@electric-sql/pglite/contrib/citext'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import fs from 'fs'
const dir = process.argv[2] || 'supabase/migrations'
const withNew = process.argv[3] !== 'old'
const db = new PGlite({ extensions: { citext, pgcrypto } })
await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}'::jsonb, created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
create function auth.role() returns text language sql stable as $$ select 'anon'::text $$;
create schema storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]); create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text, owner uuid);
create schema cron; create table cron.job (jobid serial, jobname text, schedule text, command text); create function cron.schedule(a text,b text,c text) returns bigint language sql as $$ select 1::bigint $$; create function cron.unschedule(a int) returns boolean language sql as $$ select true $$; create function cron.unschedule(a text) returns boolean language sql as $$ select true $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
`)
const files = fs.readdirSync(dir).filter(f=>/^\d{4}_.*\.sql$/.test(f)).sort()
for (const f of files) {
  if (!withNew && f.startsWith('0063')) continue
  if (f.startsWith('0056')||f.startsWith('0057')||f.startsWith('0058')) continue // prod-only university tables
  try { await db.exec(fs.readFileSync(dir+'/'+f,'utf8')) }
  catch (e) { console.log('migration issue', f, String(e.message).slice(0,120)) }
  if (f.startsWith('0001')) await db.exec(`alter table public.guest_registrations add column if not exists notes text; alter table public.promoters add column if not exists welcomed_at timestamptz; alter table public.venues add column if not exists atlas_venue_id uuid;`)
}
await db.exec(`drop function if exists public.add_guest_manual_vd(uuid,date,text,text,text,text,date,text,text,integer);`)
await db.exec(`create or replace function public.manages_venue(v uuid, uid uuid default null) returns boolean language sql as $$ select true $$;`)
await db.exec(`insert into auth.users(id,email,raw_user_meta_data) values ('11111111-1111-1111-1111-111111111111','staff@example.com','{"full_name":"Door Staff"}'); select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);`)
const q = async (sql, label) => { const r = await db.query(sql); return r.rows }
let pass = 0, fail = 0
const ok = (name, cond, extra='') => { cond ? pass++ : fail++; console.log((cond?'PASS ':'FAIL ')+name+(cond?'':'  '+extra)) }
const one = async (sql) => (await db.query(sql)).rows[0]
// next Friday (>= current_date + 1) and the Saturday after
const fri = (await one(`select (current_date + ((5 - extract(dow from current_date)::int + 7) % 7 + 7)::int)::text d`)).d
const sat = (await one(`select (${"'"+fri+"'"}::date + 1)::text d`)).d
const mon = (await one(`select (${"'"+fri+"'"}::date + 3)::text d`)).d
await db.exec(`insert into public.venues(name,slug,active,trading_days) values ('Eclipse AfterDark','eclipse-afterdark',true,'{5,6}'),('Eclipse','eclipse',true,'{0,5,6}') on conflict (slug) do update set trading_days=excluded.trading_days, name=excluded.name, active=true;`)
console.log((await q(`select slug,name,trading_days from public.venues order by slug`)).map(x=>JSON.stringify(x)).join('\n'))
const AD=(await one(`select id from public.venues where slug='eclipse-afterdark'`)).id, EC=(await one(`select id from public.venues where slug='eclipse'`)).id
const prom = await one(`select promoter_code from public.promoters where promoter_code='luna'`)
if (!prom) { console.log('no luna promoter; abort'); process.exit(1) }
const reg = (venue, date, n, extra='') => `select public.register_guest_vd('luna','${venue}','${date}','Guest','${n}','04000000${n}','g${n}@example.com',null,'',false,null,null,false) r`
// BEFORE the rule: existing Friday sign-ups at After Dark (like the 9 real ones)
const a1 = (await one(reg(AD, fri, '01'))).r
const a2 = (await one(reg(AD, fri, '02'))).r
ok('setup: two Friday sign-ups exist before the rule', a1.ok && a2.ok, JSON.stringify([a1,a2]))
// a crew host + a group member on that Friday
await db.exec(`update public.guest_registrations set crew_code='CREW1234', crew_size=5 where id='${a1.registration_id}'`)
if (!withNew) { console.log('old only'); process.exit(0) }
// Switch the rule on for After Dark ONLY (the post-merge file)
await db.exec(fs.readFileSync(process.argv[4]||'supabase/post-merge/guestlist_closed_days_afterdark.sql','utf8'))
const v = await q(`select slug, guestlist_closed_days from public.venues order by slug`)
console.log(JSON.stringify(v))
ok('rule set on eclipse-afterdark only', JSON.stringify(v.filter(x=>x.guestlist_closed_days.length).map(x=>x.slug))==='["eclipse-afterdark"]')
// NEW sign-ups
const n1 = (await one(reg(AD, fri, '03'))).r
ok('NEW Friday sign-up at After Dark is refused', n1.ok===false && n1.error==='guestlist_closed' && n1.reason==='closed_weekday', JSON.stringify(n1))
ok('message wording', n1.message === "There's no guest list at Eclipse AfterDark on Fridays.", n1.message)
ok('suggested = next Saturday', n1.suggested === sat, JSON.stringify(n1.suggested))
const n2 = (await one(reg(AD, sat, '04'))).r
ok('NEW Saturday sign-up at After Dark still works', n2.ok===true, JSON.stringify(n2))
const n3 = (await one(reg(EC, fri, '05'))).r
ok('NEW Friday sign-up at Eclipse (other row) still works', n3.ok===true, JSON.stringify(n3))
const n4 = (await one(`select public.join_crew('CREW1234','Join','Er','0411111111','j@example.com') r`)).r
ok('join_crew onto the Friday is refused', n4.ok===false && n4.reason==='closed_weekday', JSON.stringify(n4))
const n5 = (await one(`select public.add_group_guest((select qr_token from public.guest_registrations where id='${a1.registration_id}'),'Plus','One','0422222222','p@example.com') r`).catch(e=>({r:{err:String(e.message)}}))).r
ok('add_group_guest onto the Friday is refused', n5.ok===false && n5.reason==='closed_weekday', JSON.stringify(n5))
const n6 = (await one(`select public.add_guest_manual_vd(p_venue=>'${AD}'::uuid,p_date=>'${fri}'::date,p_first=>'Staff',p_last=>'Add',p_mobile=>'0433333333',p_email=>'s@example.com',p_dob=>null::date,p_instagram=>'') r`)).r
ok('staff add on Friday is refused without override', n6.ok===false && n6.reason==='closed_weekday', JSON.stringify(n6))
const n7 = (await one(`select public.add_guest_manual_vd(p_venue=>'${AD}'::uuid,p_date=>'${fri}'::date,p_first=>'Staff',p_last=>'Add',p_mobile=>'0433333333',p_email=>'s@example.com',p_dob=>null::date,p_instagram=>'',p_override=>true) r`)).r
ok('staff add on Friday works WITH override', n7.ok===true, JSON.stringify(n7))
const pp = (await one(`select public.register_guest_party('luna','${AD}'::uuid,'${fri}'::date,'Par','Ty','0455555555','pt@example.com',null::date,'',false,null,null,2,array['A','B']) r`)).r
ok('register_guest_party onto the Friday is refused', pp.ok===false && pp.reason==='closed_weekday', JSON.stringify(pp))
const ov = (await one(`select public.register_guest_vd('luna','${AD}'::uuid,'${fri}'::date,'Over','Ride','0466666666','ov@example.com',null::date,'',false,null,null,true) r`)).r
ok('anon-callable register_guest_vd cannot skip the rule with p_override=true', ov.ok===false && ov.reason==='closed_weekday', JSON.stringify(ov))
await db.exec(`update public.events set guestlist_open=false where venue_id='${EC}' and event_date='${fri}'`)
const lc = (await one(reg(EC, fri, '07'))).r
ok('register_guest_vd now respects events.guestlist_open=false', lc.ok===false && lc.error==='guestlist_closed' && lc.reason==='list_closed', JSON.stringify(lc))
await db.exec(`update public.events set guestlist_open=true where venue_id='${EC}' and event_date='${fri}'`)
await db.exec(fs.readFileSync(dir+'/0063_guestlist_closed_days.sql','utf8'))
ok('0063 applies a second time without error (idempotent)', true)
const still = (await one(`select guestlist_closed_days d from public.venues where slug='eclipse-afterdark'`)).d
ok('re-applying 0063 keeps the After Dark value', JSON.stringify(still)==='[5]', JSON.stringify(still))
// EXISTING registrations keep working
const r1 = await one(`select public.get_registration_by_token((select qr_token from public.guest_registrations where id='${a1.registration_id}')) r`)
ok('existing pass page data (get_registration_by_token) still reads', r1.r && r1.r.event_date===fri && r1.r.status==='registered', JSON.stringify(r1.r))
const tok2 = (await one(`select qr_token t from public.guest_registrations where id='${a2.registration_id}'`)).t
const c1 = (await one(`select public.door_check_in_by_token('${tok2}', false, null, '${fri}'::date) r`)).r
ok('existing guest scan check-in (door_check_in_by_token) still admits', c1.ok===true, JSON.stringify(c1))
const c2 = (await one(`select public.door_check_in('${a1.registration_id}') r`)).r
ok('existing guest manual check-in (door_check_in) still admits', c2.ok===true, JSON.stringify(c2))
const c3 = (await one(`select public.check_in_guest('${n7.registration_id}') r`)).r
ok('staff-overridden Friday guest checks in too', c3.ok===true, JSON.stringify(c3))
const g1 = (await one(`select public.get_crew('CREW1234') r`)).r
ok('get_crew still returns the existing crew (state unchanged)', g1 && g1.host_first==='Guest' && g1.state==='open' && Array.isArray(g1.guestlist_closed_days), JSON.stringify(g1))
const e1 = (await one(`select public.update_guest_registration('${a1.registration_id}','Guest','01-edited','04000000-01','g01@example.com',null,'',0,'fixed typo',null,null,false) r`)).r
ok('staff can still edit an existing Friday guest (details, same night)', e1.ok===true && e1.moved===false, JSON.stringify(e1))
const e2 = (await one(`select public.update_guest_registration('${a1.registration_id}','Guest','01-edited','04000000-01','g01@example.com',null,'',0,null,null,'${fri}'::date,false) r`)).r
ok('edit passing the SAME Friday date is not treated as a move', e2.ok===true && e2.moved===false, JSON.stringify(e2))
const e3 = (await one(`select public.update_guest_registration('${n2.registration_id}','Guest','04','0400000004','g04@example.com',null,'',0,null,null,'${fri}'::date,false) r`)).r
ok('moving someone ONTO the Friday is refused without override', e3.ok===false && e3.reason==='closed_weekday', JSON.stringify(e3))
const e4 = (await one(`select public.update_guest_registration('${a1.registration_id}','Guest','01-edited','04000000-01','g01@example.com',null,'',0,null,null,'${sat}'::date,false) r`)).r
ok('moving an existing Friday guest OFF the Friday to Saturday works', e4.ok===true && e4.moved===true, JSON.stringify(e4))
const cnt = (await one(`select count(*)::int n from public.guest_registrations where venue_id='${AD}' and event_id=(select id from public.events where venue_id='${AD}' and event_date='${fri}')`)).n
console.log('Friday registrations at AD now:', cnt)
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail?1:0)
