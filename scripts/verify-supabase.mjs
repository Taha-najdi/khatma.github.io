#!/usr/bin/env node
/**
 * KHATMA — vérification d'un projet Supabase avant/après déploiement.
 *
 * Usage :
 *   VITE_SUPABASE_URL=https://<ref>.supabase.co VITE_SUPABASE_ANON_KEY=<anon-key> node scripts/verify-supabase.mjs
 *   ... node scripts/verify-supabase.mjs --guest    # teste aussi la connexion invité (crée un utilisateur anonyme)
 *
 * Vérifie, avec la clé anon uniquement (jamais service_role) :
 *   1. le projet répond (/auth/v1/settings) et l'inscription est ouverte ;
 *   2. les tables et les fonctions RPC des migrations 0001–0004 existent ;
 *   3. (option --guest) la connexion anonyme « Continuer en invité » fonctionne.
 */
const url = (process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const anon = (process.env.VITE_SUPABASE_ANON_KEY || '').trim();
const testGuest = process.argv.includes('--guest');

if (!url || !anon) {
  console.error('Définissez VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY.');
  process.exit(2);
}

let failures = 0;
const ok = (msg) => console.log(`OK   ${msg}`);
const fail = (msg) => {
  failures++;
  console.log(`FAIL ${msg}`);
};

const headers = { apikey: anon, Authorization: `Bearer ${anon}`, 'Content-Type': 'application/json' };

async function req(path, init = {}) {
  const res = await fetch(`${url}${path}`, { ...init, headers: { ...headers, ...(init.headers || {}) } });
  let body = null;
  const text = await res.text();
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

const codeOf = (r) => (r.body && typeof r.body === 'object' && (r.body.code || r.body.error_code || r.body.error)) || '';

// 1. Auth settings
try {
  const r = await req('/auth/v1/settings');
  if (r.status === 200) {
    ok(`projet joignable (${url})`);
    const external = r.body?.external || {};
    const anonOn = Boolean(external.anonymous_users ?? r.body?.external_anonymous_users_enabled);
    if (r.body?.disable_signup) fail('inscription désactivée (Authentication → Sign In / Providers → Allow new users to sign up)');
    else ok('inscription ouverte');
    if (anonOn) ok('connexion invité (anonymous sign-ins) activée');
    else fail('connexion invité désactivée : Authentication → Sign In / Providers → Anonymous sign-ins → ON');
    if (r.body?.mailer_autoconfirm) ok('confirmation e-mail désactivée (connexion immédiate)');
    else console.log('INFO confirmation e-mail activée : les nouveaux comptes doivent confirmer leur adresse (ou désactivez Confirm email).');
    const providers = Object.entries(external)
      .filter(([, v]) => v === true)
      .map(([k]) => k);
    console.log(`INFO fournisseurs actifs : ${providers.join(', ') || '—'}`);
  } else {
    fail(`/auth/v1/settings → HTTP ${r.status} : ${JSON.stringify(r.body).slice(0, 200)}`);
  }
} catch (err) {
  fail(`projet injoignable : ${err?.message || err}`);
}

// 2. Tables (une table absente renvoie PGRST205 ; une table présente mais protégée par RLS/grants renvoie 401/403 ou 200)
for (const table of ['profiles', 'khatmas', 'khatma_members', 'khatma_parts', 'announcements', 'notifications', 'reading_progress', 'bookmarks', 'reading_log', 'user_achievements', 'quran_divisions']) {
  const r = await req(`/rest/v1/${table}?select=*&limit=1`);
  const missing = r.status === 404 || /PGRST205|does not exist|schema cache/i.test(String(codeOf(r)));
  if (missing) fail(`table public.${table} introuvable (migration 0001 non appliquée ?)`);
  else ok(`table public.${table} présente (HTTP ${r.status})`);
}

// 3. Fonctions RPC (absente → 404 PGRST202 ; présente mais réservée → 401/403)
for (const [fn, payload] of [
  ['get_invite_preview', { p_code: 'VERIFY00' }],
  ['get_user_stats', {}],
  ['explore_khatmas', {}],
  ['ensure_daily_reminder', {}],
]) {
  const r = await req(`/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(payload) });
  const missing = r.status === 404 || /PGRST202|Could not find the function/i.test(String(codeOf(r)));
  if (missing) fail(`fonction public.${fn} introuvable (migration 0002 non appliquée ?)`);
  else ok(`fonction public.${fn} présente (HTTP ${r.status})`);
}

// 4. Colonnes récentes (palette, is_guest, kind des favoris)
for (const [table, col, migration] of [
  ['profiles', 'palette', '0003'],
  ['profiles', 'is_guest', '0003'],
  ['bookmarks', 'kind', '0004'],
]) {
  const r = await req(`/rest/v1/${table}?select=${col}&limit=1`);
  const missing = r.status === 404 || /PGRST204|PGRST205|column .* does not exist|schema cache/i.test(String(codeOf(r)));
  if (missing) fail(`colonne public.${table}.${col} introuvable (migration ${migration} non appliquée ?)`);
  else ok(`colonne public.${table}.${col} présente (HTTP ${r.status})`);
}

// 5. Connexion invité réelle (option --guest)
if (testGuest) {
  const r = await req('/auth/v1/signup', { method: 'POST', body: JSON.stringify({ data: {}, gotrue_meta_security: {} }) });
  const hasSession = Boolean(r.body?.access_token || r.body?.session?.access_token);
  if (r.status === 200 && hasSession) {
    ok('connexion invité opérationnelle (session anonyme créée)');
  } else {
    fail(`connexion invité impossible (HTTP ${r.status}) : ${JSON.stringify(r.body).slice(0, 240)}`);
  }
}

console.log(failures === 0 ? '\nSupabase est prêt pour Khatma.' : `\n${failures} problème(s) à corriger.`);
process.exit(failures === 0 ? 0 : 1);
