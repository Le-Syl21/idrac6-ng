// Values as the pages show them. Every function takes the raw text (or null) and gives a string.
import { t } from './i18n.js';

const pick = (map) => (v) => (v in map ? t(map[v]) : v ?? '');
const onOff = (a, b) => (v) => (v === null ? '' : t(+v === 1 ? a : b));
export const ROLES = { 511: 'Administrator', 499: 'Operator', 1: 'Read only', 0: 'None' };
export const IPMI = { 4: 'Administrator', 3: 'Operator', 2: 'User', 15: 'None' };
export const NICMODE = { 0: 'Dedicated', 1: 'Shared', 2: 'Shared, failover to LOM 2', 3: 'Shared, failover to all LOMs' };
export const SESSION = { webgui: 'Web', CLP: 'SM-CLP', racadm: 'RACADM', vKVM: 'Virtual console', vMedia: 'Virtual media' };
export const EMU = { 0: 'CD', 1: 'Hard disk', 2: 'Floppy' };
export const PART = { 0: 'Idle', 1: 'Initialising', 2: 'Formatting', 3: 'Creating', 4: 'Deleting', 5: 'Uploading', 6: 'Downloading',
  7: 'Attached', 8: 'Detached', 9: 'N/A' };
export const HEALTH = { 0: 'OK', 1: 'Warning', 2: 'Critical' };

const num = (v) => (v !== null && /^-?\d+(\.\d+)?$/.test(v.trim()) ? +v : null);
export const btu = (w) => Math.round(w * 3.413);

export const F = {
  text: (v) => v ?? '',
  yesno: onOff('Yes', 'No'),
  enabled: onOff('Enabled', 'Disabled'),
  power: (v) => (v === '1' ? t('ON') : v === '0' ? t('OFF') : t('UNKNOWN')),
  // The express service code is the service tag read in base 36.
  express: (v) => (v && /^[0-9a-z]{4,10}$/i.test(v) ? String(parseInt(v, 36)) : ''),
  none: (v) => (!v || v === 'None' ? t('None') : v),
  prefix64: (v) => (v ? `${v}/64` : ''),
  nic: pick(NICMODE),
  plugin: pick({ 0: 'Native', 1: 'Java' }),
  attach: pick({ 0: 'Detached', 1: 'Attached', 2: 'Attached on demand' }),
  conn: (v) => (v === null ? '' : t(+v > 0 ? 'Connected' : 'Not connected')),
  redundancy: (v) => t({ full: 'Full', lost: 'Lost', degraded: 'Degraded' }[(v || '').toLowerCase()] || 'Disabled'),
  role: (v) => (v === null || v === '' ? '' : ROLES[v & 511] ? t(ROLES[v & 511]) : t('Custom')),
  ipmi: (v) => t(IPMI[v] || 'Unknown'),
  session: (v) => t(SESSION[v] || v || ''),
  emu: pick(EMU), part: pick(PART), health: pick(HEALTH),
  fs: pick({ 0: 'RAW', 1: 'EXT2', 2: 'EXT3', 3: 'FAT16', 4: 'FAT32' }),
  ad: (v) => (v === null ? '' : t(v === '2' ? 'Yes' : 'No')),
  ldap: (v) => (v === null ? '' : t(v === '3' ? 'Yes' : 'No')),
  schema: (v) => (v === null ? '' : t(v === '1' ? 'Extended schema' : 'Standard schema')),
  secret: (v) => (v ? '********' : ''),
  cert: (v) => v || t('No valid certificate is loaded.'),
  watts: (v) => (num(v) === null ? v ?? '' : `${v} W | ${btu(+v)} BTU/hr`),
  watt: (v) => (v ? `${v} W` : ''),
  toBtu: (v) => (num(v) === null ? '' : String(btu(+v))),
  amps: (v) => (v === 'powerOff' || !v ? '' : `${v} A`),
  mb: (v) => (v ? `${v} MB` : ''),
  kwh: (v) => (v ? `${v} kWh` : ''),
  amp: (v) => (v ? `${v} A` : ''),
  na: (v) => (v ? v : t('N/A')),
  boot: (v) => (!v || /System Boot/.test(v) ? t('System boot') : v),
  severity: (v) => t(v || 'Unknown'),
  fw: pick({ '-1': 'Not active', 0: 'Not active', 1: 'Copying the image', 2: 'Image copied', 3: 'Reading the header', 4: 'Verifying', 5: 'Verified',
    6: 'Writing', 7: 'Complete', 8: 'Terminated', 9: 'Failed', 10: 'Verification failed', 11: 'Recovery image complete',
    12: 'Recovery image failed', 13: 'Downgrade not allowed' }),
  image: pick({ 0: 'None', 1: 'iDRAC6 firmware image', 2: 'System services recovery image' }),
};
