export const VALID_TABS = new Set([
  'overview',
  'print',
  'pack',
  'products',
  'history',
  'analytics',
]);

export function hasSpecialAuthOrSyncParams(loc) {
  if (!loc) return false;
  const hash = String(loc.hash || '');
  const search = String(loc.search || '');
  return (
    hash.startsWith('#sla_sync=') ||
    /(?:^|[#&])(access_token|refresh_token|type=recovery|error|error_description)=/i.test(hash) ||
    /(?:^|[?&])(code|token_hash|error|error_description)=/i.test(search)
  );
}

export function readTabFromLocation(loc) {
  if (!loc) return 'overview';
  const rawPath = String(loc.pathname || '')
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase();
  if (rawPath && VALID_TABS.has(rawPath)) {
    return rawPath;
  }

  const rawHash = String(loc.hash || '').replace(/^#/, '').toLowerCase();
  if (
    !rawHash ||
    rawHash.startsWith('sla_sync=') ||
    rawHash.includes('=')
  ) {
    return 'overview';
  }
  return VALID_TABS.has(rawHash) ? rawHash : 'overview';
}

export function pathForTab(tab) {
  if (!tab || tab === 'overview' || !VALID_TABS.has(tab)) return '/';
  return `/${tab}`;
}
