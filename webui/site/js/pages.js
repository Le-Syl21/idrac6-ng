// Every page as data. The renderer (render.js) knows nothing about a particular page, except the few
// drawings named in custom.js. Labels are English texts and keys of i18n.js.
//
// Rows: a value is { label, get, fmt, show }. A control adds ctl ('check', 'text', 'password', 'select',
// 'radio', 'file', 'area'), options, unit, max, and `set`: the name that a future write will use, listed
// in sets.js. Controls are disabled, but those that forms.js sends (the form has the id of the page).
// Sections: { title, id, rows | cols | pre | buttons | custom, show }. `show` gets the answer.

const on = (n) => (a) => a.get(n) === '1';
// A value: label, name of the get (null: none), format, options.
const v = (label, get, fmt = 'text', o = {}) => ({ label, get, fmt, ...o });
const ctl = (kind) => (label, get, o = {}) => ({ label, get, ctl: kind, set: get, ...o });
const c = ctl('check'), x = ctl('text'), pw = ctl('password'), file = (label, set, o = {}) => ({ label, ctl: 'file', set, ...o });
const s = (label, get, options, o = {}) => ({ label, get, ctl: 'select', set: get, options, ...o });
const r = (label, get, options, o = {}) => ({ label, get, ctl: 'radio', set: get, options, ...o });
const head = (label) => ({ head: label });
// the port of the console relay (custom.js relayPort), beside Dell's console port
const RELAY = { label: 'Remote port (WebSocket client)', custom: 'relayPort', hint: 'the console of these pages' };
const RELAY_NOTE = 'The console of these pages connects to the iDRAC on a port of its own (WebSocket over TLS). If a service of the iDRAC is set to the same port, for example with RACADM, the console moves to the next free port, and comes back when its port is free again.';
const apply = (...sets) => ({ buttons: [{ label: 'Apply', set: sets }] });
const go = (label, to) => ({ label, to });
const back = (label, to) => ({ buttons: [{ label, to, plain: true }] });
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i + 1));

const PRIV = [['4', 'Administrator'], ['3', 'Operator'], ['2', 'User']];
const PRIV0 = [['0', 'Administrator'], ['1', 'Operator'], ['2', 'User']];
const BAUD = [['0', '9600 bps'], ['1', '19.2 kbps'], ['2', '57.6 kbps'], ['3', '115.2 kbps']];
const OFFON = [['0', 'Disabled'], ['1', 'Enabled']];
const ROLE = [['511', 'Administrator'], ['499', 'Operator'], ['1', 'Read only'], ['0', 'None']];
const RIGHTS = ['Log in to the iDRAC', 'Configure the iDRAC', 'Configure users', 'Clear logs', 'Execute server control commands',
  'Access the virtual console', 'Access virtual media', 'Test alerts', 'Execute diagnostic commands'];

// The IPv6 addresses that exist: "::" and empty ones are hidden, as on the original pages.
const isV6 = (n) => (a) => { const val = a.get(n); return !!val && val !== '::' && val !== '::/0'; };
const SITELOCAL = ['v6SiteLocal', ...Array.from({ length: 13 }, (_, i) => `v6SiteLocal${i + 3}`)];
const V6MORE = SITELOCAL.map((n, i) => v(`IP address ${i + 2}`, n, 'text', { show: isV6(n) }));
const prefixed = (val, a) => (val ? `${val}/${a.get('v6Prefix') ?? ''}` : '');
const LINKLOCAL = v('Link local address', 'v6LinkLocal', 'prefix64', { show: isV6('v6LinkLocal') });

const THRESHOLD = [['Status', 'sensorStatus', 'icon'], ['Probe name', 'name'], ['Reading', 'reading', 'units'],
  ['Warning threshold, min', 'minWarning', 'units'], ['Warning threshold, max', 'maxWarning', 'units'],
  ['Failure threshold, min', 'minFailure', 'units'], ['Failure threshold, max', 'maxFailure', 'units']];
const DISCRETE = (reading = 'Reading') => [['Status', 'sensorStatus', 'icon'], ['Probe name', 'name'], [reading, 'reading']];
const REDUNDANCY = { custom: 'redundancy' };
const sensors = (title, gets, list, cols, o = {}) => ({ title, gets, sections: [{ title: o.title, id: 'probes', list, item: 'sensor', cols }] });

const VFK = ['vfkListSDInfoDell', 'vfkLicense', 'amea_sd_present', 'vmActSes'];
// Without a card the answer has zeros; the space and the health are only known of vFlash cards.
const CARD = (a) => a.get('vfkSDCardPresent') !== '0', VFLASH = (a) => CARD(a) && a.get('vfkCardSupported') !== '0';
const VFKNOTE = { custom: 'vfkNote' };
const CERT = { pre: 'ad_certificate', fmt: 'cert' };

// --- users and directories share these
const roleGroups = (p, withDomain) => ({
  title: 'Group settings', grid: ['Role group', withDomain ? 'Group name' : 'Group DN', ...(withDomain ? ['Group domain'] : []), 'Group privilege'],
  lines: range(5, (i) => [{ text: `${i}` }, v('', `${p}${i}Name`), ...(withDomain ? [v('', `${p}${i}Domain`)] : []), v('', `${p}${i}Priv`, 'role')]),
});
const roleStep = (p, withDomain, step) => range(5, (i) => ({
  title: `${step} — ${i}`, sections: [
    { title: 'Role group', rows: [x(withDomain ? 'Group name' : 'Group DN', `${p}${i}Name`, { max: withDomain ? 255 : 1024 }), ...(withDomain ? [x('Group domain', `${p}${i}Domain`, { max: 255 })] : [])] },
    { title: 'Role group privileges', rows: [s('Role group privilege level', `${p}${i}Priv`, ROLE, { other: 'Custom', f: `${p}${i}Priv.role` }),
      ...RIGHTS.map((l, b) => c(l, `${p}${i}Priv`, { bit: b, f: `${p}${i}Priv.b${b}` }))] }],
}));

export const PAGES = {
  // ------------------------------------------------------------ System
  sysSummary: { title: 'System summary', dell: 'sysSummaryData.html', poll: 30,
    gets: ['pwState', 'sysDesc', 'sysRev', 'hostName', 'osName', 'osVersion', 'svcTag', 'biosVer', 'fwVersion', 'LCCfwVersion',
      'v4Enabled', 'v4IPAddr', 'v6Enabled', 'v6LinkLocal', 'v6Addr', 'v6SiteLocal', 'macAddr', 'batteries', 'fansRedundancy', 'fans',
      'intrusion', 'psRedundancy', 'powerSupplies', 'rmvsRedundancy', 'removableStorage', 'temperatures', 'voltages', 'kvmEnabled'],
    // Dell's page asks for the logs in later requests: the first answer is already long to come.
    more: [['RecentEventLogEntries'], ['GetRecentWorkNotes']],
    sections: [{ panels: [
      { title: 'Server health', custom: 'health' }, { title: 'Virtual console preview', custom: 'preview' },
      { title: 'Server information', rows: [v('Power state', 'pwState', 'power', { to: 'powercontrol' }),
        ...[['System model', 'sysDesc'], ['System revision', 'sysRev'], ['System host name', 'hostName'], ['Operating system', 'osName'],
          ['Operating system version', 'osVersion'], ['Service tag', 'svcTag']].map(([l, g]) => v(l, g, 'text', { to: 'sysinfo' })),
        v('Express service code', 'svcTag', 'express', { to: 'sysinfo' }), v('BIOS version', 'biosVer', 'text', { to: 'sysinfo' }),
        v('Firmware version', 'fwVersion', 'text', { to: 'sysinfo' }), v('IP address(es)', 'v4IPAddr', 'addresses', { to: 'sysinfo' }),
        v('iDRAC MAC address', 'macAddr', 'text', { to: 'sysinfo' }), v('Lifecycle Controller firmware', 'LCCfwVersion', 'text', { to: 'sysinfo' })] },
      { title: 'Quick launch tasks', links: [
        { label: 'Power ON / OFF', set: 'pwState', act: 'power', right: 16 }, { label: 'Power cycle the system (cold boot)', set: 'pwState', act: 'cycle', right: 16, show: (a) => a.get('pwState') !== '0' },
        { label: 'Open the virtual console', to: 'console', right: 32 }, { label: 'View the system event log', to: 'sel' },
        { label: 'View the iDRAC log', to: 'raclog' }, { label: 'Update the firmware', to: 'fwupdate', right: 2 },
        { label: 'Reset the iDRAC', set: 'iDracReset', act: 'reset', right: 2 }] }] },
    { title: 'Recent logged events', list: 'RecentEventLogEntries', item: 'RecentEventLogEntry', options: [go('View the system event log', 'sel')],
      cols: [['Severity', 'severity', 'icon'], ['Date/Time', 'dateTime', 'boot'], ['Description', 'description']], empty: 'The log is empty.' },
    { title: 'Recent work notes', list: 'workNoteEntries', item: 'workNoteEntry', options: [go('View the work notes', 'worknotes')],
      cols: [['Date/Time', 'wntimestamp'], ['Notes', 'worknote']], empty: 'There are no work notes.' }] },

  sysinfo: { title: 'System details', dell: 'sysinfo.html', jump: true,
    gets: ['sysDesc', 'biosVer', 'svcTag', 'hostName', 'osName', 'osVersion', 'sysRev', 'LCCfwVersion', 'recoveryAction', 'initCountdown',
      'presentCountdown', 'datetime', 'fwVersion', 'fwUpdated', 'hwVersion', 'macAddr', 'v4Enabled', 'v4IPAddr', 'v4Gateway', 'v4NetMask',
      'v4DHCPEnabled', 'v4DHCPServers', 'v4DNS1', 'v4DNS2', 'v6Enabled', 'v6Addr', 'v6Gateway', 'v6DHCPEnabled', 'v6LinkLocal', 'v6Prefix',
      ...SITELOCAL, 'racName', 'v6DHCPServers', 'v6DNS1', 'v6DNS2',
      ...['NicEtherMac', 'NiciSCSIMac', 'NicEtherVMac'].flatMap((n) => range(4, (i) => n + i))],
    sections: [{ title: 'Main system chassis', id: 'sys', rows: [head('System information'), v('Description', 'sysDesc'), v('BIOS version', 'biosVer'),
      v('Service tag', 'svcTag'), v('Express service code', 'svcTag', 'express'), v('Host name', 'hostName'), v('OS name', 'osName'),
      v('OS version', 'osVersion'), v('System revision', 'sysRev'), v('Lifecycle Controller firmware', 'LCCfwVersion'),
      head('Auto recovery'), v('Recovery action', 'recoveryAction', 'none'), v('Initial countdown', 'initCountdown'), v('Present countdown', 'presentCountdown'),
      head('Embedded NIC MAC addresses'), ...range(4, (i) => [['Ethernet', 'NicEtherMac'], ['iSCSI', 'NiciSCSIMac'], ['Virtual MAC', 'NicEtherVMac']]
        .map(([l, n]) => v(l, n + i, 'text', { pre: `NIC${i}`, show: (a) => !!a.get(n + i) }))).flat()] },
    { title: 'Remote access controller', id: 'rac', rows: [head('RAC information'), v('Name', 'racName'), v('Product information', 'productInformation', 'text', { show: (a) => a.has('productInformation') }), v('Date/Time', 'datetime'),
      v('Firmware version', 'fwVersion'), v('Firmware updated', 'fwUpdated'), v('Hardware version', 'hwVersion'), v('MAC address', 'macAddr'),
      head('IPv4 information'), v('IPv4 enabled', 'v4Enabled', 'yesno'), v('IP address', 'v4IPAddr'), v('Subnet mask', 'v4NetMask'), v('Gateway', 'v4Gateway'),
      v('DHCP enabled', 'v4DHCPEnabled', 'yesno'), v('Use DHCP to obtain DNS server addresses', 'v4DHCPServers', 'yesno'),
      v('Preferred DNS server', 'v4DNS1'), v('Alternate DNS server', 'v4DNS2'),
      head('IPv6 information'), v('IPv6 enabled', 'v6Enabled', 'yesno'), v('IP address 1', 'v6Addr', prefixed, { show: isV6('v6Addr') }), v('IP gateway', 'v6Gateway'),
      LINKLOCAL, ...V6MORE, v('Autoconfiguration enabled', 'v6DHCPEnabled', 'yesno'), v('Use DHCPv6 to obtain DNS server addresses', 'v6DHCPServers', 'yesno'),
      v('Preferred DNS server', 'v6DNS1'), v('Alternate DNS server', 'v6DNS2')] }] },

  sysinventory: { title: 'System inventory', dell: 'sysinventory.html', jump: true, gets: ['GetInv'], retry: ['GetInvConfig'],
    sections: [{ title: 'Hardware inventory', id: 'hw', custom: 'hwInventory' }, { title: 'Firmware inventory', id: 'fw', custom: 'fwInventory' }] },

  firstboot: { title: 'First boot device', dell: 'firstboot.html', gets: ['vmBootOnce', 'firstBootDevice', 'vfkLicense'], more: [['vfkListPartition']],
    sections: [{ title: 'First boot device', note: 'Choose the first boot device of this server.', rows: [
      s('First boot device', 'firstBootDevice', { 0: 'No override', 1: 'PXE', 6: 'BIOS setup', 15: 'Local floppy/primary removable media', 5: 'Local CD/DVD',
        2: 'Hard drive', 9: 'NIC BEV iSCSI', 7: 'Virtual floppy', 8: 'Virtual CD/DVD/ISO', 16: 'Local SD card' }, { extra: 'partitions' }), c('Boot once', 'vmBootOnce')] }, apply()] },

  remotesyslog: { title: 'Remote syslog settings', dell: 'remoteSyslog.html', also: ['kvmPort', 'webHTTPPort', 'webHTTPSPort', 'sshPort', 'telnetPort'],
    sections: [{ title: 'Remote syslog settings', rows: [c('Remote syslog enabled', 'remoteSyslogEnabled'), ...range(3, (i) => x(`Syslog server ${i}`, `remoteSyslogSvr${i}`, { max: 254 })),
      x('Port number', 'remoteSyslogPort', { max: 10 })] }, apply()] },

  powercontrol: { title: 'Power control', dell: 'powercontrol.html', gets: ['pwState'], poll: 5,
    sections: [{ custom: 'powerStatus' }, { title: 'Power control operations', rows: [{ ctl: 'radios', set: 'pwState', options: [['1', 'Power on the system', 0], ['0', 'Power off the system', 1],
      ['4', 'NMI (non-masking interrupt)', 1], ['5', 'Graceful shutdown', 1], ['3', 'Reset the system (warm boot)', 1], ['2', 'Power cycle the system (cold boot)', 1]] }] }, apply('pwState')] },

  powerbudget: { title: 'Power budget', dell: 'powerbudget.html', gets: ['budgetpowerdata'],
    sections: [{ title: 'Power budget information', grid: ['Attribute', 'Value (in watts)', 'Value (in BTU/hr)'], lines: [
      [{ text: 'System minimum power consumption' }, v('', 'minPPCwatts'), v('', 'minPPCwatts', 'toBtu')],
      [{ text: 'System maximum power consumption' }, v('', 'maxPPCwatts'), v('', 'maxPPCwatts', 'toBtu')]] },
    { title: 'Power budget', rows: [c('Enabled', 'pbtEnabled'), x('Power cap in watts', 'pbThreshWatts', { max: 6 }),
      x('Power cap in BTU/hr', 'pbThreshWatts', { fmt: 'toBtu', set: null, max: 6, derive: 'btu' }),
      x('Power cap in percentage (of the system maximum)', 'pbThreshWatts', { max: 3, derive: 'pct', fmt: (w, a) => { const m = +a.get('minPPCwatts'), x = +a.get('maxPPCwatts'); return w ? String(x === m ? 0 : Math.round(((w - m) / (x - m)) * 100)) : ''; }, set: null })] }, apply()] },

  sel: { title: 'System event log', dell: 'sel.html', gets: ['eventLogEntries'], options: [go('Advanced settings', 'seladvopt')],
    sections: [{ title: 'System event log', note: 'Select a column heading to sort the log.', list: 'eventLogEntries', item: 'eventLogEntry', sort: true,
      cols: [['Severity', 'severity', 'icon'], ['Date/Time', 'dateTime', 'boot', 'dateTimeOrder'], ['Description', 'description']], empty: 'The log is empty.' },
    { buttons: [{ label: 'Clear log', set: ['clearSEL'], act: 'clear', right: 8 }, { label: 'Save as', csv: 'sel' }] }] },
  seladvopt: { title: 'System event log advanced settings', dell: 'seladvopt.html', parent: 'sel',
    sections: [{ title: 'System event log', rows: [c('OEM event filtering enabled', 'OemEventFilteringEnabled')] }, apply(), back('Return to the system event log', 'sel')] },
  postcode: { title: 'POST code', dell: 'sysLogPostCode.html', gets: ['postcode'],
    sections: [{ grid: ['Severity', 'POST code', 'Description'], lines: [[v('', 'severity', 'icon'), v('', 'postcode'), v('', 'description')]] }] },
  lastcrash: { title: 'Last crash screen', dell: 'lastcrash.html', gets: ['asrEnabled'],
    sections: [{ title: 'Last crash screen', note: 'The managed system must have automatic recovery configured.', rows: [v('Automatic system recovery agent', 'asrEnabled', 'enabled')],
      foot: 'The name of the picture is only written into the original page by the iDRAC itself: no get gives it, so the picture cannot be shown here yet.' },
    { buttons: [{ label: 'Clear the last crash screen', set: ['clearASR'], act: 'clear' }] }] },
  lastboot: { title: 'Boot capture', dell: 'lastboot.html', gets: ['bootCapFileData'],
    sections: [{ title: 'Boot cycles', note: 'Recordings of the last three boot cycles.', custom: 'bootCapture',
      foot: 'Playing a recording starts a Java program on the original page (get captureFile): it is left out.' }] },
  worknotes: { title: 'Work notes', dell: 'Worknotes.html', gets: ['GetWorkNotes'],
    sections: [{ title: 'Add a work note', note: 'A note has at most 50 characters.', rows: [x('Work note', null, { set: 'PutWorkNotes', max: 50 })] },
      { buttons: [{ label: 'Save', set: ['PutWorkNotes'], apply: true }] },
      { title: 'Work notes', list: 'workNoteEntries', item: 'workNoteEntry', cols: [['Date/Time', 'wntimestamp'], ['Notes', 'worknote']], empty: 'There are no work notes.' }] },

  listpef: { title: 'Platform events', dell: 'listpef.html', jump: true, gets: ['getPEF'],
    note: 'Traps follow the global setting and the filters below; e-mail alerts follow the global setting only.',
    sections: [{ title: 'Platform event filters configuration', id: 'cfg', rows: [r('Platform event filter alerts', 'PEFglobal', [['1', 'Enabled'], ['0', 'Disabled']], { set: 'setAllPEFalerts' })] },
      { title: 'Platform event filters list', id: 'list', custom: 'pef' }, apply('setPEF', 'setAllPEFalerts')] },
  lpefdest: { title: 'Platform event alert destinations', dell: 'lpefdest.html',
    sections: [...[['IPv4 destination list', 'Destination IPv4 address', ''], ['IPv6 destination list', 'Destination IPv6 address', 'V6']].map(([t, l, p]) => ({ title: t,
      grid: ['Destination number', 'State', l, 'Test'], lines: range(4, (i) => [{ text: `${i}` }, c(`${i}: State`, `snmp${p}TrapDest${i}Ena`), x(`${i}: ${l}`, `snmp${p}TrapIP${i}`, { max: 64 }), { label: 'Send', set: 'sendSNMPtrap', button: true, act: 'test', arg: p ? i + 4 : i }]) })),
    { title: 'Community string', rows: [pw('Community string', 'snmpCommunity', { max: 18 })] }, apply()] },
  lpefemail: { title: 'E-mail alert settings', dell: 'lpefemail.html',
    sections: [{ title: 'Destination e-mail addresses', grid: ['Alert number', 'State', 'Destination e-mail address', 'Description', 'Test'],
      lines: range(4, (i) => [{ text: `${i}` }, c(`${i}: State`, `pm_bool_email_alert${i}_enabled`), x(`${i}: Destination e-mail address`, `pm_str_email_alert${i}_destination`, { max: 64 }),
        x(`${i}: Description`, `pm_str_email_alert${i}_body`, { max: 64 }), { label: 'Send', set: 'sendmail', button: true, act: 'test', arg: i }]) },
    { title: 'SMTP (e-mail) server address', rows: [x('SMTP server IP address, FQDN or DNS name', 'pm_str_email_server_address', { max: 50 })] }, apply()] },

  // The console itself (app.js mounts console/console.js): no reading, nothing to save.
  console: { title: 'Virtual console', parent: 'vkvm', right: 32, gets: [], console: true, sections: [] },
  // Dell's tab bar leaves this page out for a user with neither console (32) nor media (64).
  vkvm: { title: 'Virtual console and virtual media', dell: 'vkvm.html', right: 96, options: [{ label: 'Open the virtual console', to: 'console', right: 32 }],
    sections: [{ title: 'Virtual console', rows: [v('Virtual console enabled', 'kvmEnabled', 'yesno'), v('Video encryption enabled', 'kvmEncEnabled', 'yesno'), v('Max sessions', 'kvmMaxSessions'),
      v('Active sessions', 'kvmActSes'), v('Local server video enabled', 'localVideo', 'yesno'), v('Remote port (thick client)', 'kvmPort'), RELAY, v('Plug-in type', 'kvmPluginType', 'plugin')] },
    { title: 'Virtual media', rows: [v('Status', 'vmAttachStatus', 'attach'), { label: 'Max sessions', text: '1' }, v('Active sessions', 'vmActSes'), v('Virtual media encryption enabled', 'vmEncEnabled', 'yesno'),
      v('Floppy emulation', 'vmFloppyEmul', 'yesno'), v('Connection status', 'vmActSes', 'conn'), v('Boot once enabled', 'bootonceEnabled', 'yesno')] },
    { title: 'Server', rows: [v('Name shown by the console', 'hostname')] }] },
  vkvmconfig: { title: 'Configuration', dell: 'vkvmconfig.html', also: ['webHTTPPort', 'webHTTPSPort', 'sshPort', 'telnetPort', 'remoteSyslogPort'],
    sections: [{ title: 'Virtual console', right: 32, note: RELAY_NOTE, rows: [c('Enabled', 'kvmEnabled'), s('Max sessions', 'kvmMaxSessions', [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']]), v('Active sessions', 'kvmActSes'),
      x('Remote port (thick client)', 'kvmPort'), { ...RELAY, edit: true }, c('Video encryption enabled', 'kvmEncEnabled', { truthy: true }), c('Local server video enabled', 'localVideo'), s('Plug-in type', 'kvmPluginType', [['0', 'Native'], ['1', 'Java']])] },
    { title: 'Virtual media', right: 64, rows: [s('Status', 'vmAttachStatus', [['0', 'Detached'], ['1', 'Attached'], ['2', 'Attached on demand']]), { label: 'Max sessions', text: '1' }, v('Active sessions', 'vmActSes'),
      c('Virtual media encryption enabled', 'vmEncEnabled', { truthy: true }), c('Floppy emulation', 'vmFloppyEmul'), v('Connection status', 'vmActSes', 'conn'), c('Boot once enabled', 'bootonceEnabled')] }, apply()] },

  vflash: { title: 'SD card properties', dell: 'vflash.html', gets: VFK, sections: [VFKNOTE, { title: 'SD card', rows: [v('Name', 'vfkName', 'text', { show: CARD }), v('Size', 'vfkSize', 'mb', { show: CARD }), v('Available space', 'vfkAvailableSpace', 'mb', { show: VFLASH }),
    v('Write protected', 'vfkWriteProtected', 'yesno', { show: CARD }), v('Health', 'vfkHealth', 'health', { show: VFLASH }), c('vFlash enabled', 'vfkSDEnable')] },
  { buttons: [{ label: 'Apply', set: ['vfkSDEnable'] }, { label: 'Initialise', act: 'initialise', set: ['vfkSDInitialize'] }] }] },
  vflashmanage: { title: 'Manage partitions', dell: 'vflashmanagepartition.html', gets: VFK, more: [['vfkListPartition']], sections: [VFKNOTE, { title: 'Partitions', list: 'vfkListPartition', item: 'vfkPartition', custom: 'partitions' },
    apply('vfkPartAttach', 'vfkPartDetach', 'vfkPartReadOnly', 'vfkPartReadWrite', 'vfkPartDelete')] },
  vflashcreate: { title: 'Create empty partition', dell: 'vflashcreatepartition.html', gets: VFK, more: [['vfkListPartition']], sections: [VFKNOTE, { title: 'Options', rows: [
    { ...s('Index', null, {}, { set: 'vfkPartID' }), extra: 'freeIndex' }, x('Label', null, { set: 'vfkPartLabel', max: 6 }), s('Emulation type', null, [['2', 'Floppy'], ['1', 'Hard disk']], { set: 'vfkPartEmu' }),
    x('Size', null, { set: 'vfkPartSize', unit: 'MB', max: 30 })] }, apply('vfkEmptPartCreate')] },
  vflashimage: { title: 'Create partition from image file', dell: 'vflashcreatepartitionfromimage.html', gets: VFK, more: [['vfkListPartition']], sections: [VFKNOTE, { title: 'Options',
    note: 'Images are limited to 2 GB, and to 256 MB on cards that are not vFlash cards.', rows: [{ ...s('Index', null, {}, { set: 'upload:vflash' }), extra: 'freeIndex' },
      x('Label', null, { set: 'upload:vflash', max: 6 }), s('Emulation type', null, [['2', 'Floppy'], ['1', 'Hard disk'], ['0', 'CD']], { set: 'upload:vflash' }), file('Image location', 'upload:vflash')] }, apply('upload:vflash')] },
  vflashformat: { title: 'Format partition', dell: 'vflashformatpartition.html', gets: VFK, more: [['vfkListPartition']], sections: [VFKNOTE, { title: 'Options', rows: [
    { ...s('Label', null, {}, { set: 'vfkPartID' }), extra: 'formatPart' }, s('Format type', null, [['1', 'EXT2'], ['2', 'EXT3'], ['3', 'FAT16'], ['4', 'FAT32']], { set: 'vfkPartFormatType' })] }, apply('vfkPartFormat')] },
  vflashdownload: { title: 'Download partition', dell: 'vflashdownloadpartition.html', gets: VFK, more: [['vfkListPartition']], sections: [VFKNOTE, { title: 'Options',
    note: 'Not available for cards that are not vFlash cards.', rows: [{ ...s('Label', null, {}, { set: 'upload:vflashdownload' }), extra: 'downPart' }] },
  { buttons: [{ label: 'Download', set: ['upload:vflashdownload'] }] }] },
  remotefileshr: { title: 'Remote file share', dell: 'remotefileshr.html', gets: ['remoteFileshrUser', 'remoteFileshrImage', 'remoteFileshrStatus', 'remoteFileshrPwd'],
    sections: [{ title: 'Remote file share', rows: [x('User name', 'remoteFileshrUser', { max: 40 }), pw('Password', 'remoteFileshrPwd', { max: 40 }), x('Image file path', 'remoteFileshrImage'), v('Status', 'remoteFileshrStatus', (q) => (q === '1' ? 'Connected' : 'Not connected'))] },
      { buttons: [{ label: 'Disconnect', act: 'disconnect', set: ['remoteFileshrAction'] }, { label: 'Connect', act: 'connect', set: ['remoteFileshrAction'] }, { label: 'Read the progress of a disconnection', read: ['remoteFileshrDisconnectStatus'], plain: true }] }] },

  // ------------------------------------------------------------ iDRAC settings
  rac: { title: 'iDRAC information', dell: 'rac.html', jump: true, sections: [
    { title: 'iDRAC information', id: 'info', rows: [v('Device type', 'racName'), v('Product information', 'productInformation'), v('Hardware version', 'hwVersion'), v('Firmware version', 'fwVersion'), v('Firmware updated', 'fwUpdated'), v('RAC time', 'datetime'),
      v('Number of possible active sessions', 'ipmiMaxSessions'), v('Number of current sessions', 'ipmiSessionCount'), v('LAN enabled', 'netEnabled', 'yesno'), v('IPMI version', 'ipmiVersion')] },
    { title: 'Network settings', id: 'net', rows: [v('MAC address', 'macAddr'), v('NIC selection mode', 'netMode', 'nic')] },
    { title: 'IPv4 settings', id: 'v4', rows: [v('IPv4 enabled', 'v4Enabled', 'yesno'), v('DHCP enabled', 'v4DHCPEnabled', 'yesno'), v('IP address', 'v4IPAddr'), v('Subnet mask', 'v4NetMask'), v('Gateway', 'v4Gateway'),
      v('Use DHCP to obtain DNS server addresses', 'v4DHCPServers', 'yesno'), v('Preferred DNS server', 'v4DNS1'), v('Alternate DNS server', 'v4DNS2')] },
    { title: 'IPv6 settings', id: 'v6', rows: [v('IPv6 enabled', 'v6Enabled', 'yesno'), v('Autoconfiguration enabled', 'v6DHCPEnabled', 'yesno'), v('IP address 1', 'v6Addr', prefixed, { also: ['v6Prefix'], show: isV6('v6Addr') }), v('IP gateway', 'v6Gateway'),
      LINKLOCAL, ...V6MORE, v('Use DHCPv6 to obtain DNS server addresses', 'v6DHCPServers', 'yesno'), v('Preferred DNS server', 'v6DNS1'), v('Alternate DNS server', 'v6DNS2')] }] },

  network: { title: 'Network', dell: 'network.html', jump: true, options: [go('Advanced settings', 'networkadv')], also: ['totalSharedLOMs', 'ameaPresent', 'scEnabled'],
    note: 'Changing the NIC address settings closes every session; the other changes reset the NIC.', sections: [
      { title: 'Network settings', id: 'net', rows: [s('NIC selection', 'netMode', [['0', 'Dedicated'], ['1', 'Shared'], ['2', 'Shared, failover to LOM 2'], ['3', 'Shared, failover to all LOMs']], { only: (k, a) => (k === '0' ? a.get('ameaPresent') === '1' : k === '1'
        ? a.get('totalSharedLOMs') !== '0' : k === '2' ? +a.get('totalSharedLOMs') >= 2 : +a.get('totalSharedLOMs') >= 4) }),
      v('MAC address', 'macAddr'), c('Enable NIC', 'netEnabled'), r('Auto negotiation', 'autoNeg', [['1', 'On'], ['0', 'Off']]), r('Network speed', 'netSpeed', [['1', '100 Mb'], ['0', '10 Mb']]),
      r('Duplex mode', 'duplex', [['0', 'Full'], ['1', 'Half']]), x('NIC MTU', 'nicMTU', { max: 80 })] },
      { title: 'Common settings', id: 'common', rows: [c('Register the iDRAC on DNS', 'dnsEnabled'), x('DNS iDRAC name', 'hostname', { max: 63 }), c('Automatic DNS domain name', 'dhcpForDNSDomain'), x('DNS domain name', 'dnsDomain', { max: 254 })] },
      { title: 'IPv4 settings', id: 'v4', rows: [c('Enable IPv4', 'v4Enabled'), c('Enable DHCP', 'v4DHCPEnabled'), x('IP address', 'v4IPAddr', { max: 80 }), x('Gateway', 'v4Gateway', { max: 15 }), x('Subnet mask', 'v4NetMask', { max: 15 }),
        c('Use DHCP to obtain DNS server addresses', 'v4DHCPServers'), x('Preferred DNS server', 'v4DNS1', { max: 15 }), x('Alternate DNS server', 'v4DNS2', { max: 15 })] },
      { title: 'IPv6 settings', id: 'v6', rows: [c('Enable IPv6', 'v6Enabled'), c('Enable autoconfiguration', 'v6DHCPEnabled'), x('IP address 1', 'v6Addr', { max: 65 }), x('Prefix length', 'v6Prefix', { max: 3 }), x('Gateway', 'v6Gateway', { max: 65 }),
        { ...LINKLOCAL, fmt: 'text' }, ...V6MORE, c('Use DHCPv6 to obtain DNS server addresses', 'v6DHCPServers'), x('Preferred DNS server', 'v6DNS1', { max: 65 }), x('Alternate DNS server', 'v6DNS2', { max: 65 })] },
      { title: 'IPMI settings', id: 'ipmi', rows: [c('Enable IPMI over LAN', 'ipmiLAN'), s('Channel privilege level limit', 'ipmiMinPriv', PRIV), pw('Encryption key', 'ipmiKey', { max: 40 })] },
      { title: 'VLAN settings', id: 'vlan', rows: [c('Enable VLAN ID', 'vlan'), x('VLAN ID', 'vlanID', { max: 80 }), x('Priority', 'vlanPriority', { max: 80 })] }, apply()] },
  networkadv: { title: 'Network security', dell: 'networkadv.html', parent: 'network', sections: [{ title: 'Network security', rows: [c('IP range enabled', 'ipRangeEnabled'), x('IP range address', 'ipRangeAddress', { max: 80 }), x('IP range subnet mask', 'ipRangeSubnetMask', { max: 80 }),
    c('IP blocking enabled', 'ipBlockingEnabled'), x('IP blocking fail count', 'ipBlockingFailCount', { max: 80 }), x('IP blocking fail window', 'ipBlockingFailWindow', { unit: 'seconds', max: 80 }), x('IP blocking penalty time', 'ipBlockingPenaltyTime', { unit: 'seconds', max: 80 })] },
  apply(), back('Return to the network configuration', 'network')] },

  users: { title: 'Users', dell: 'userlist.html', gets: ['user'], sections: [{ title: 'Users', note: 'Select the number of a user to configure it.', custom: 'users' }] },
  usermenu: { title: 'User main menu', dell: 'users.html', parent: 'users', param: true, gets: ['ameaPresent'], note: 'Choose what to configure or to view for this user.', sections: [
    { title: 'User configuration', choice: [go('Configure user', 'useredit')] },
    { title: 'Smart card configuration', choice: [go('Upload user certificate', 'usercert'), go('View user certificate', 'usercertview'), go('Upload trusted CA certificate', 'userca'), go('View trusted CA certificate', 'usercaview')] },
    { title: 'SSH key configuration', show: (a) => a.get('ameaPresent') !== '0', choice: [go('Upload SSH key(s)', 'sshupload'), go('View/remove SSH key(s)', 'sshview')] },
    { buttons: [{ label: 'Next', next: true }, { label: 'Go back to the users', to: 'users', plain: true }] }] },
  useredit: { title: 'User configuration', dell: 'useredit.html', parent: 'usermenu', param: true, gets: ['user'], sections: [{ custom: 'userEdit' }, apply('user'), back('Go back to the user main menu', 'usermenu')] },
  usercert: { title: 'User certificate upload', dell: 'usercertupload.html', parent: 'usermenu', param: true, gets: [], sections: [{ title: 'User certificate', rows: [file('File path', 'upload:usercert', { f: 'up.file' })] }, apply('upload:usercert'), back('Go back to the user main menu', 'usermenu')] },
  userca: { title: 'Trusted CA certificate upload', dell: 'usercacertupload.html', parent: 'usermenu', param: true, gets: [], sections: [{ title: 'Trusted CA certificate', rows: [file('File path', 'upload:userca', { f: 'up.file' })] }, apply('upload:userca'), back('Go back to the user main menu', 'usermenu')] },
  usercertview: { title: 'View user certificate', dell: 'get_user_certview.html', parent: 'usermenu', param: true, gets: ['user_certificate(#)'], sections: [{ title: 'Certificate', pre: 'user_certificate', fmt: 'cert' }, back('Go back to the user main menu', 'usermenu')] },
  usercaview: { title: 'View trusted CA certificate', dell: 'get_ca_certview.html', parent: 'usermenu', param: true, gets: ['ca_certificate(#)'], sections: [{ title: 'Certificate', pre: 'ca_certificate', fmt: 'cert' }, back('Go back to the user main menu', 'usermenu')] },
  sshview: { title: 'View/remove SSH key(s)', dell: 'get_sshkey_view.html', parent: 'usermenu', param: true, gets: ['user_sshkey(#)'],
    sections: [...range(4, (i) => ({ title: `SSH key ${i}`, pre: `user_sshkey${i}`, rows: [c('Remove', null, { set: ['user_sshkey_rmv_idx', 'user_sshkey_rmv'], f: `rmv.${i}`, label2: `SSH key ${i}` })] })), apply('user_sshkey_rmv_idx', 'user_sshkey_rmv'), back('Go back to the user main menu', 'usermenu')] },
  sshupload: { title: 'Upload SSH key(s)', dell: 'sshkeyupload.html', parent: 'usermenu', param: true, gets: [],
    sections: [{ title: 'SSH keys', rows: range(4, (i) => [r(`SSH key ${i}`, null, [['0', 'Upload a file'], ['1', 'Paste the key']], { set: 'upload:sshkey', f: `sk.mode${i}` }),
      file(`SSH key ${i}: file`, 'upload:sshkey', { f: `sk.file${i}` }), ctl('area')(`SSH key ${i}: text`, null, { set: 'upload:sshkey', f: `sk.text${i}` })]).flat() }, apply('upload:sshkey'), back('Go back to the user main menu', 'usermenu')] },

  dirservice: { title: 'Directory service', dell: 'dirservice.html', gets: ['LDAPEnableMode'], sections: [{ title: 'Directory service', note: 'Active Directory and generic LDAP cannot be used at the same time.', rows: [
    c('Microsoft Active Directory', 'LDAPEnableMode', { equals: '2', to: 'adsummary', f: 'dir.ad' }), c('Generic LDAP directory service', 'LDAPEnableMode', { equals: '3', to: 'ldapsummary', f: 'dir.ldap' })] }, apply()] },
  adsummary: { title: 'Active Directory configuration and management', dell: 'adsummary.html', parent: 'dirservice',
    also: [...range(40, (i) => `ADUserDomain${i}`), 'cfgADDcSRVLookupbyUserdomain', 'cfgADDcSRVLookupDomainName'], sections: [
      { title: 'Common settings', rows: [v('Active Directory enabled', 'LDAPEnableMode', 'ad'), v('Single sign-on enabled', 'SSOEnabled', 'yesno'), v('Schema selection', 'ADExtendedSchemaEnabled', 'schema'), v('User domain name', 'ADUserDomain1', 'domains'),
        v('Timeout', 'ADTimeOut'), ...range(3, (i) => v(`Domain controller server address ${i} (FQDN or IP)`, `ADDomainServer${i === 1 ? '' : i}`, 'text', { show: (a) => a.get('cfgADDcSRVLookupEnable') !== '1' })),
        v('Look up domain controllers with DNS', 'cfgADDcSRVLookupEnable', (q, a, t) => (a.get('cfgADDcSRVLookupbyUserdomain') !== '0' ? t('User domain from login') : a.get('cfgADDcSRVLookupDomainName', { max: 254 }) || ''), { show: on('cfgADDcSRVLookupEnable') }),
        v('Certificate validation enabled', 'ADCertValidationEnabled', 'yesno')] },
      { title: 'Active Directory CA certificate', ...CERT },
      { title: 'Extended schema settings', show: on('ADExtendedSchemaEnabled'), rows: [v('iDRAC name', 'ADDracName'), v('iDRAC domain name', 'ADDracDomain')] },
      { title: 'Standard schema settings', show: (a) => a.get('ADExtendedSchemaEnabled') !== '1', rows: [...range(3, (i) => v(`Global catalog server address ${i} (FQDN or IP)`, `ADGlobalCatalogDomain${i === 1 ? '' : i}`, 'text', { show: (a) => a.get('cfgADGcSRVLookupEnable') !== '1' })),
        v('Look up global catalog servers with DNS', 'cfgADGcSRVLookupEnable', (q, a) => a.get('cfgADRootDomain') || '', { also: ['cfgADRootDomain'], show: on('cfgADGcSRVLookupEnable') })] },
      { ...roleGroups('ADGroup', true), show: (a) => a.get('ADExtendedSchemaEnabled') !== '1' },
      { buttons: [go('Test settings', 'adtest'), go('Configure Active Directory', 'admgmt')] }] },
  admgmt: { title: 'Active Directory configuration and management', dell: 'admgmt.html', parent: 'adsummary', also: range(40, (i) => `ADUserDomain${i}`), steps: [
    { title: 'Step 1 of 4', sections: [{ title: 'Certificate settings', note: 'Certificate used when the iDRAC opens an SSL connection to the directory.', rows: [c('Enable certificate validation', 'ADCertValidationEnabled')] },
      { title: 'Upload directory service CA certificate', rows: [file('Directory service CA certificate', 'upload:adca', { f: 'ad.cafile' })] }, { buttons: [{ label: 'Upload', set: ['upload:adca'], act: 'upca' }] },
      { title: 'Current directory service CA certificate', ...CERT },
      { title: 'Upload Kerberos keytab', rows: [file('Kerberos keytab', 'upload:keytab', { f: 'ad.keytab' })] }, { buttons: [{ label: 'Upload', set: ['upload:keytab'], act: 'upkeytab' }] }] },
    { title: 'Step 2 of 4', sections: [{ title: 'Common settings', rows: [c('Enable Active Directory', 'LDAPEnableMode', { equals: '2', f: 'ad.on' }), c('Enable single sign-on', 'SSOEnabled'),
      ctl('area')('User domain name', 'ADUserDomain1', { hint: 'one per line, at most 40', set: range(40, (i) => `ADUserDomain${i}`), f: 'ad.domains' }),
      x('Timeout (15 - 300)', 'ADTimeOut', { unit: 'seconds', max: 3 }), r('Domain controllers', 'cfgADDcSRVLookupEnable', [['1', 'Look up domain controllers with DNS'], ['0', 'Specify domain controller addresses']]),
      r('DNS lookup by', 'cfgADDcSRVLookupbyUserdomain', [['1', 'User domain from login'], ['0', 'Specify a domain']]), x('Domain to look up', 'cfgADDcSRVLookupDomainName', { max: 254 }),
      ...range(3, (i) => x(`Domain controller server address ${i} (FQDN or IP)`, `ADDomainServer${i === 1 ? '' : i}`, { max: 254 }))] }] },
    { title: 'Step 3 of 4', sections: [{ title: 'Schema selection', rows: [r('Schema selection', 'ADExtendedSchemaEnabled', [['1', 'Extended schema'], ['2', 'Standard schema']])] }] },
    { title: 'Step 4 of 4 (extended schema)', when: (v) => v.ADExtendedSchemaEnabled === '1', sections: [{ title: 'Extended schema settings', rows: [x('iDRAC name', 'ADDracName', { max: 235 }), x('iDRAC domain name', 'ADDracDomain', { max: 255 })] }] },
    { title: 'Step 4a of 4 (standard schema)', when: (v) => v.ADExtendedSchemaEnabled !== '1', sections: [{ title: 'Standard schema settings', rows: [r('Global catalog servers', 'cfgADGcSRVLookupEnable', [['1', 'Look up global catalog servers with DNS'], ['0', 'Specify global catalog server addresses']]), x('Root domain name', 'cfgADRootDomain', { max: 254 }),
      ...range(3, (i) => x(`Global catalog server address ${i} (FQDN or IP)`, `ADGlobalCatalogDomain${i === 1 ? '' : i}`, { max: 254 }))] }, roleGroups('ADGroup', true)] },
    ...roleStep('ADGroup', true, 'Step 4b of 4, role group').map((st) => ({ ...st, when: (v) => v.ADExtendedSchemaEnabled !== '1' }))], cancel: 'adsummary' },
  adtest: { title: 'Test Active Directory settings', dell: 'adtest.html', parent: 'adsummary', gets: [], sections: [{ title: 'Test results', custom: 'adTest' },
    { title: 'Test user', rows: [x('Test user name', null, { set: 'addiag', max: 512, f: 'dt.user' }), pw('Test user password', null, { set: 'addiag', max: 512, f: 'dt.pw' })] },
    { buttons: [{ label: 'Start test', set: ['addiag'], act: 'test' }, { label: 'Save as', set: ['addiag'], act: 'save' }] },
    { title: 'Test log', custom: 'adLog' }, back('Return to Active Directory configuration', 'adsummary')] },
  ldapsummary: { title: 'Generic LDAP configuration and management', dell: 'ldapsummary.html', parent: 'dirservice', sections: [
    { title: 'Common settings', rows: [v('Generic LDAP enabled', 'xLDAPEnableMode', 'ldap'), v('Use the distinguished name to search group membership', 'xGLNameSearchEnabled', 'yesno'), v('LDAP server address', 'xGLServer'), v('LDAP server port', 'xGLServerPort'),
      v('Bind DN', 'xGLBindDN'), v('Bind password', 'xGLBindPwd', 'secret'), v('Base DN to search', 'xGLBaseDN'), v('Attribute of user login', 'xGLUserLogin'), v('Attribute of group membership', 'xGLGroupMem'), v('Search filter', 'xGLSearchFilter'),
      v('Certificate validation enabled', 'xGLCertValidationEnabled', 'enabled')] },
    { title: 'Directory service CA certificate', ...CERT }, roleGroups('xGLGroup', false), { buttons: [go('Test settings', 'ldaptest'), go('Configure generic LDAP', 'ldapmgmt')] }] },
  ldapmgmt: { title: 'Generic LDAP configuration and management', dell: 'ldapmgmt.html', parent: 'ldapsummary', steps: [
    { title: 'Step 1 of 3', sections: [{ title: 'Certificate settings', note: 'Certificate used when the iDRAC opens an SSL connection to the directory.', rows: [c('Enable certificate validation', 'xGLCertValidationEnabled')] },
      { title: 'Upload directory service CA certificate', rows: [file('Directory service CA certificate', 'upload:adca', { f: 'gl.cafile' })] }, { buttons: [{ label: 'Upload', set: ['upload:adca'], act: 'upca' }] },
      { title: 'Current directory service CA certificate', ...CERT }] },
    { title: 'Step 2 of 3', sections: [{ title: 'Common settings', rows: [c('Enable generic LDAP', 'xLDAPEnableMode', { equals: '3', set: 'LDAPEnableMode', f: 'gl.on' }), c('Use the distinguished name to search group membership', 'xGLNameSearchEnabled', { hint: 'otherwise the user name is used' }),
      x('LDAP server address', 'xGLServer', { hint: 'FQDN or IP, as in the server certificate if it is validated', max: 1024 }), x('LDAP server port', 'xGLServerPort', { hint: 'SSL only', max: 254 }), x('Bind DN', 'xGLBindDN', { hint: 'needed without anonymous bind', max: 254 }),
      pw('Bind password', 'xGLBindPwd', { hint: 'needed without anonymous bind', max: 254 }), x('Base DN to search', 'xGLBaseDN', { hint: 'required, e.g. dc=example,dc=com', max: 254 }), x('Attribute of user login', 'xGLUserLogin', { hint: 'e.g. uid', max: 254 }),
      x('Attribute of group membership', 'xGLGroupMem', { hint: 'e.g. member', max: 254 }), x('Search filter', 'xGLSearchFilter', { hint: 'optional, e.g. objectclass=*', max: 1024 })] }] },
    { title: 'Step 3a of 3', sections: [roleGroups('xGLGroup', false)] }, ...roleStep('xGLGroup', false, 'Step 3b of 3, role group')], cancel: 'ldapsummary' },
  ldaptest: { title: 'Test generic LDAP settings', dell: 'ldaptest.html', parent: 'ldapsummary', gets: [], sections: [{ title: 'Test results', custom: 'ldapTest' },
    { title: 'Test user', rows: [x('Test user name', null, { set: 'addiag', max: 254, f: 'dt.user' }), pw('Test user password', null, { set: 'addiag', max: 254, f: 'dt.pw' })] },
    { buttons: [{ label: 'Start test', set: ['addiag'], act: 'test' }, { label: 'Save as', set: ['addiag'], act: 'save' }] },
    { title: 'Test log', custom: 'ldapLog' }, back('Return to generic LDAP configuration', 'ldapsummary')] },

  ssl: { title: 'SSL', dell: 'ssl.html', gets: [], sections: [{ title: 'Option', choice: [go('Generate a certificate signing request (CSR)', 'csr'), go('Upload server certificate', 'sslupload'), go('View server certificate', 'sslview')] }, { buttons: [{ label: 'Next', next: true }] }] },
  csr: { title: 'Generate a certificate signing request (CSR)', dell: 'get_gencsr.html', parent: 'ssl', sections: [{ title: 'Certificate signing request', note: 'A new request prevents the upload of a certificate made for the previous one.',
    rows: [x('Common name', 'commonName', { max: 254, set: 'serverCSR', f: 'commonName' }), x('Organization name', 'orgName', { max: 254, set: 'serverCSR', f: 'orgName' }), x('Organization unit', 'orgUnit', { max: 254, set: 'serverCSR', f: 'orgUnit' }), x('Locality', 'locality', { max: 254, set: 'serverCSR', f: 'locality' }),
      x('State name', 'stateName', { max: 254, set: 'serverCSR', f: 'stateName' }), { ...s('Country code', 'countryCode', {}, { set: 'serverCSR', f: 'countryCode' }), extra: 'countries' }, x('E-mail', 'email', { max: 254, set: 'serverCSR', f: 'email' })] },
  { buttons: [{ label: 'Generate', set: ['serverCSR'], act: 'generate', right: 2 }] }, back('Go back to the SSL menu', 'ssl')] },
  sslupload: { title: 'Upload server certificate', dell: 'sslcertupload.html', parent: 'ssl', gets: [], sections: [{ title: 'Server certificate', note: 'The iDRAC restarts after the upload and is not available for a few minutes.', rows: [file('File path', 'upload:sslcert', { f: 'up.file' })] }, apply('upload:sslcert'), back('Go back to the SSL menu', 'ssl')] },
  sslview: { title: 'View server certificate', dell: 'get_certview.html', parent: 'ssl', gets: ['certificate'], sections: [{ title: 'Certificate', pre: 'certificate' }, back('Go back to the SSL menu', 'ssl')] },

  serial: { title: 'Serial', dell: 'serial.html', options: [go('Terminal mode settings', 'terminal')], also: ['scEnabled'], note: 'RAC serial and IPMI serial exclude each other.', sections: [
    { title: 'IPMI serial', rows: [s('Connection mode settings', 'ipmiConMode', [['0', 'Direct connect basic mode'], ['1', 'Direct connect terminal mode']]), s('Baud rate', 'ipmiBaud', BAUD), s('Flow control', 'ipmiFlow', [['0', 'None'], ['1', 'RTS/CTS (hardware)']]), s('Channel privilege level limit', 'ipmiPrivLevel', PRIV0)] },
    { title: 'RAC serial', rows: [c('Enabled', 'racSerialEnabled'), x('Timeout', 'racTimeout', { unit: 'seconds', max: 6 }), c('Redirect enabled', 'racRedirectEna'), s('Baud rate', 'racBaud', [['9600', '9600 bps'], ['19200', '19.2 kbps'], ['57600', '57.6 kbps'], ['115200', '115.2 kbps']]),
      x('Escape key', 'racEscKey', { max: 3 }), x('History buffer size', 'racHistBuf', { max: 4 }), x('Login command', 'racLoginCmd', { max: 80 })] }, apply()] },
  terminal: { title: 'Terminal mode settings', dell: 'terminal.html', parent: 'serial', sections: [{ title: 'Terminal mode settings', rows: [s('Line editing', 'lineEditEnabled', OFFON), s('Delete control', 'deleteControl', [['0', 'Output <del> for <bksp> or <del>'], ['1', 'Output <bksp><sp><bksp> for <bksp> or <del>']]),
    s('Echo control', 'echoControl', OFFON), s('Handshaking control', 'handshakingControl', OFFON), s('New line sequence', 'newLineSeq', [['0', 'None'], ['1', '<CR-LF>'], ['2', '<NULL>'], ['3', '<CR>'], ['4', '<LF-CR>'], ['5', '<LF>']]), s('Input new line sequence', 'inputNewLineSeq', [['0', '<CR>'], ['1', '<NULL>']])] }, apply(), back('Return to the serial port configuration', 'serial')] },
  sol: { title: 'Serial over LAN', dell: 'sol.html', options: [go('Advanced settings', 'soladv')], sections: [{ title: 'Serial over LAN', rows: [c('Enable serial over LAN', 'serialOverLanEnabled'), s('Baud rate', 'serialOverLanBaud', BAUD), s('Channel privilege level limit', 'serialOverLanPriv', PRIV0)] }, apply()] },
  soladv: { title: 'Serial over LAN advanced settings', dell: 'soladv.html', parent: 'sol', sections: [{ title: 'Serial over LAN', rows: [x('Character accumulate interval', 'serialOverLanAccInt', { unit: 'seconds', max: 3 }), x('Character send threshold', 'serialOverLanSendThsh', { max: 3 })] }, apply(), back('Return to the serial over LAN configuration', 'sol')] },

  services: { title: 'Services', dell: 'services.html', jump: true, also: ['scEnabled', 'kvmPort', 'remoteSyslogPort'], sections: [
    { title: 'Local configuration', id: 'local', rows: [c('Disable the local configuration through the option ROM', 'romDisabled'), c('Disable the local configuration through RACADM', 'racadmDisabled')] },
    { title: 'Web server', id: 'web', rows: [c('Enabled', 'webEnabled'), v('Max sessions', 'webMaxSessions'), v('Active sessions', 'webSessionCount'), x('Timeout', 'webTimeout', { unit: 'seconds', max: 6 }), x('HTTP port number', 'webHTTPPort', { max: 6 }), x('HTTPS port number', 'webHTTPSPort', { max: 6 }),
      s('SSL encryption', 'websslEncryption', [['0', 'Auto negotiate'], ['1', '128 bits or more'], ['2', '168 bits or more'], ['3', '256 bits or more']])] },
    { title: 'SSH', id: 'ssh', rows: [c('Enabled', 'sshEnabled'), v('Max sessions', 'sshMaxSessions'), v('Active sessions', 'sshSessionCount'), x('Timeout', 'sshTimeout', { unit: 'seconds', max: 6 }), x('Port number', 'sshPort', { max: 6 })] },
    { title: 'Telnet', id: 'telnet', rows: [c('Enabled', 'telnetEnabled'), v('Max sessions', 'telnetMaxSessions'), v('Active sessions', 'telnetSessionCount'), x('Timeout', 'telnetTimeout', { unit: 'seconds', max: 6 }), x('Port number', 'telnetPort', { max: 6 })] },
    { title: 'Remote RACADM', id: 'racadm', rows: [c('Enabled', 'racadmEnabled'), v('Active sessions', 'racadmSessionCount')] },
    { title: 'SNMP agent', id: 'snmp', rows: [c('Enabled', 'snmpEnabled'), pw('SNMP community name', 'snmpCommunityServices', { max: 31 })] },
    { title: 'Automatic system recovery agent', id: 'asr', rows: [c('Enabled', 'asrEnabled')] }, apply()] },
  smartcard: { title: 'Smart card', dell: 'smartcard.html', sections: [{ title: 'Smart card', note: 'Smart card logon needs a local or Active Directory user certificate.', rows: [s('Configure smart card logon', 'scEnabled', [['0', 'Disabled'], ['1', 'Enabled'], ['2', 'Enabled with remote RACADM']]), c('Check the CRL for smart card logon', 'scCRLCheck')] }, apply('scEnabled', 'ipmiLAN', 'racSerialEnabled')] },

  raclog: { title: 'iDRAC log', dell: 'raclog.html', gets: ['racLogEntries'], sections: [{ title: 'iDRAC log', note: 'Select a column heading to sort the log.', list: 'racLogEntries', item: 'racLogEntry', sort: true,
    cols: [['Date/Time', 'dateTime', 'text', 'dateTimeOrder'], ['Source', 'source'], ['Description', 'description']], empty: 'The log is empty.' }, { buttons: [{ label: 'Clear log', set: ['clearRACLog'], act: 'clear', right: 8 }, { label: 'Save as', csv: 'rac' }] }] },
  fwupdate: { title: 'Firmware update', dell: 'fwupdate.html', right: 2, gets: ['fwSemStatus', 'fwUpdateState', 'spfwInfo', 'fwVersion'], sections: [
    { title: 'Upload (step 1 of 3)', note: 'Choose the file to upload.', rows: [file('File path', 'upload:firmware')] }, { buttons: [{ label: 'Upload', set: ['upload:firmware', 'fwUpdateState'] }] },
    { title: 'Rollback (step 1 of 3)', note: 'Switch to the standby firmware.' , rows: [] }, { buttons: [{ label: 'Rollback', set: ['fwRollback', 'fwUpdateState'] }, { label: 'Read the standby version', read: ['fwVersion', 'rollBackfwVersion'], plain: true }] },
    { title: 'Status (step 2 of 3)', rows: [v('Uploaded image', 'spfwInfo', 'image'), v('Current version', 'fwVersion'), v('New version', 'spfwVer', 'text', { noget: true, show: (a) => !['', '0', null].includes(a.get('spfwInfo')) }), v('Update state', 'fwUpdateState'), { ...c('Preserve configuration', null, { set: 'fwUpdate' }), checked: true }] },
    { buttons: [{ label: 'Next', set: ['fwUpdate'] }, { label: 'Cancel', set: ['fwUpdateState'] }, { label: 'Read the progress of an update (step 3 of 3)', read: ['fwProgress', 'fwUpdate'], plain: true }] }] },
  sessions: { title: 'Sessions', dell: 'ssninfo.html', gets: ['activeSessions'], sections: [{ title: 'Sessions', list: 'sessionList', item: 'session', cols: [['Session ID', 'sessionId'], ['User name', 'userName'], ['IP address', 'ipAddress'], ['Session type', 'sessionType', 'session'], ['Terminate', 'isKillable', 'kill']], empty: 'No session.' }] },
  identify: { title: 'Identify', dell: 'troubleShootIdentify.html', sections: [{ title: 'Identify', note: 'Identify the server by its blinking LCD.', rows: [c('Identify server', 'IdentifyEnable'), x('Identify server timeout', 'IdentifyTimeout', { unit: 'seconds', max: 3 })] }, apply()] },
  diagnostics: { title: 'Diagnostics console', dell: 'diagnostics.html', right: 256, gets: [], options: [{ label: 'Reset the iDRAC', set: 'iDracReset', act: 'reset', right: 2 }], sections: [{ title: 'Diagnostics console', note: 'Reads the network state of the iDRAC. These are gets on the original page too.', custom: 'diag' }] },

  // ------------------------------------------------------------ components
  batteries: { ...sensors('Batteries', ['batteries'], 'discreteSensorList', DISCRETE('State'), { title: 'Individual battery elements' }), dell: 'listbat.html' },
  fans: { title: 'Fans', dell: 'listfan.html', gets: ['fans', 'fansRedundancy'], sections: [{ title: 'Fan redundancy', ...REDUNDANCY }, { title: 'Probe list', list: 'thresholdSensorList', item: 'sensor', cols: THRESHOLD }] },
  intrusion: { ...sensors('Intrusion', ['intrusion'], 'discreteSensorList', DISCRETE('State')), dell: 'listintr.html' },
  powersupplies: { title: 'Power supplies', dell: 'listpowersup.html', gets: ['powerSupplies', 'psRedundancy', 'psRedundancyPolicy'], sections: [{ title: 'Power supplies redundancy', ...REDUNDANCY },
    { title: 'Individual power supply elements', list: 'psSensorList', item: 'sensor', cols: [['Status', 'sensorStatus', 'icon'], ['Location', 'location'], ['Type', 'type'], ['Input wattage', 'inputWattage'], ['Max wattage', 'maxWattage'], ['Online status', 'onlineStatus'], ['FW version', 'fwVersion']] },
    { title: 'Redundancy policy', show: (a) => !['0', null].includes(a.get('redundancyCapability')), rows: [s('Redundancy policy', 'redundancyPolicy', [['1', 'No redundancy'], ['R', 'Power supply redundancy']], { set: 'psRedundancyPolicySet' })], ...{ buttons: [{ label: 'Apply', set: ['psRedundancyPolicySet'] }] } }] },
  flashmedia: { title: 'Removable flash media', dell: 'rmstorage.html', gets: ['removableStorage', 'rmvsRedundancy'], sections: [{ title: 'Internal dual SD module', ...REDUNDANCY },
    { title: 'Internal SD module status', list: 'remsSensorList', item: 'sensor', cols: [['Status', 'sensorStatus', 'icon'], ['Location', 'location'], ['Online status', 'onlineStatus']] }] },
  temperatures: { ...sensors('Temperatures', ['temperatures'], 'thresholdSensorList', THRESHOLD), dell: 'listtemp.html' },
  voltages: { ...sensors('Voltages', ['voltages'], 'discreteSensorList', DISCRETE()), dell: 'listvolt.html' },
  powermonitor: { title: 'Power monitoring', dell: 'powermonitor.html', jump: true, gets: ['powermonitordata', 'systemLevel', 'voltages'], options: [go('Show graph', 'powergraph')], sections: [
    { title: 'Power monitoring', id: 'pm', list: 'thresholdSensorList', item: 'sensor', cols: [['Status', 'sensorStatus', 'icon'], ['Probe name', 'name'], ['Reading', 'reading', 'watts'], ['Warning threshold', 'maxWarning', 'watts'], ['Failure threshold', 'maxFailure', 'watts']] },
    { title: 'Amperage', id: 'amp', custom: 'amperage' },
    { title: 'Power tracking statistics', id: 'pts', grid: ['Statistic', 'Measurement start time', 'Measurement finish time', 'Reading'], lines: [[{ text: 'Energy consumption' }, v('', 'ptsStc1'), v('', 'ptsFtc1'), v('', 'ptsReadingc1', 'kwh')]], buttons: [{ label: 'Reset', set: ['resetEntity'], act: 'reset', arg: 1, right: 2 }] },
    { title: 'Power peak statistics', id: 'peak', grid: ['Statistic', 'Measurement start time', 'Peak time', 'Reading'], lines: [[{ text: 'System peak power' }, v('', 'ptsStmp1'), v('', 'ptsFtw1'), v('', 'ptsReadingw1', 'watt')],
      [{ text: 'System peak amperage' }, v('', 'ptsStmp1'), v('', 'ptsFta1'), v('', 'ptsReadinga1', 'amp')]], buttons: [{ label: 'Reset', set: ['resetEntity'], act: 'reset', arg: 2, right: 2 }] },
    { title: 'Power consumption', id: 'pc', grid: ['Statistic', 'Last minute', 'Last hour', 'Last day', 'Last week'], lines: [['Average power consumption', 'pcAve', 'watts'], ['Max power consumption', 'pcMax', 'watts'], ['Max power time', 'pcMaxPt', 'text'], ['Min power consumption', 'pcMin', 'watts'], ['Min power time', 'pcMinPt', 'text']]
      .map(([l, p, f]) => [{ text: l }, ...['Lm', 'Lh', 'Day', 'Lw'].map((q) => v('', p + q, f === 'watts' ? 'asis' : f))]) },
    { title: 'Headroom', id: 'room', grid: ['Statistic', 'Reading'], lines: [[{ text: 'System instantaneous headroom' }, v('', 'hInstantaneous', 'watts')], [{ text: 'System peak headroom' }, v('', 'hPeak', 'watts')]] }] },
  powergraph: { title: 'Power graphs', dell: 'powerGraph.html', parent: 'powermonitor', gets: ['powergraphdata(0)'], poll: 60, sections: [{ title: 'Power graph settings', custom: 'graphSettings' }, { title: 'Power consumption in watts', custom: 'graphWatts' }, { title: 'Current consumption in amps', custom: 'graphAmps' }, back('Return to power monitoring', 'powermonitor')] },
  lcd: { title: 'LCD', dell: 'lcd.html', gets: ['lcdColor', 'lcdText', 'lcdBlink'], poll: 6, sections: [{ custom: 'lcd' }] },
};

// The tree on the left, its tabs, and the second row of tabs.
const single = (id, label) => ({ id, label, tabs: [{ label: 'Properties', pages: [[id, label]] }] });
export const TREE = [
  { id: 'system', label: 'System', tabs: [
    { label: 'Properties', pages: [['sysSummary', 'System summary'], ['sysinfo', 'System details'], ['sysinventory', 'System inventory']] },
    { label: 'Setup', pages: [['firstboot', 'First boot device'], ['remotesyslog', 'Remote syslog settings']] },
    { label: 'Power', pages: [['powercontrol', 'Power control'], ['powerbudget', 'Power budget']] },
    { label: 'Logs', pages: [['sel', 'System event log'], ['postcode', 'POST code'], ['lastcrash', 'Last crash screen'], ['lastboot', 'Boot capture'], ['worknotes', 'Work notes']] },
    { label: 'Alerts', pages: [['listpef', 'Platform events'], ['lpefdest', 'Trap settings'], ['lpefemail', 'E-mail alert settings']] },
    { label: 'Console/Media', enterprise: true, pages: [['vkvm', 'Virtual console and virtual media'], ['vkvmconfig', 'Configuration']] },
    { label: 'vFlash', enterprise: true, pages: [['vflash', 'SD card properties'], ['vflashmanage', 'Manage partitions'], ['vflashcreate', 'Create empty partition'], ['vflashimage', 'Create from image'], ['vflashformat', 'Format partition'], ['vflashdownload', 'Download partition']] },
    { label: 'Remote file share', enterprise: true, pages: [['remotefileshr', 'Remote file share']] }] },
  { id: 'idrac', label: 'iDRAC settings', tabs: [
    { label: 'Properties', pages: [['rac', 'iDRAC information']] },
    { label: 'Network/Security', pages: [['network', 'Network'], ['users', 'Users'], ['dirservice', 'Directory service'], ['ssl', 'SSL'], ['serial', 'Serial'], ['sol', 'Serial over LAN'], ['services', 'Services'], ['smartcard', 'Smart card']] },
    { label: 'Logs', pages: [['raclog', 'iDRAC log']] },
    { label: 'Update', pages: [['fwupdate', 'Firmware update']] },
    { label: 'Sessions', pages: [['sessions', 'Sessions']] },
    { label: 'Troubleshooting', pages: [['identify', 'Identify'], ['diagnostics', 'Diagnostics console']] }] },
  single('batteries', 'Batteries'), single('fans', 'Fans'), single('intrusion', 'Intrusion'), single('powersupplies', 'Power supplies'),
  single('flashmedia', 'Removable flash media'), single('temperatures', 'Temperatures'), single('voltages', 'Voltages'),
  single('powermonitor', 'Power monitoring'), single('lcd', 'LCD'),
];

// Names asked by a page: its list, or what its rows say.
const CONTAINERS = { PEFglobal: 'getPEF' };
export function rowsOf(page) {
  const out = []; const walk = (o) => {
    if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === 'object') { if (o.ctl || o.get !== undefined || o.set) out.push(o); for (const k of ['sections', 'steps', 'panels', 'rows', 'lines', 'buttons', 'links', 'options', 'choice']) if (k !== 'options' || Array.isArray(o.options)) walk(o[k]); }
  };
  walk(page); return out;
}
export function getsOf(page, param) {
  const list = page.gets || [...rowsOf(page).flatMap((o) => [o.get, ...(o.also || [])]).filter(Boolean), ...(page.also || []),
    ...(JSON.stringify(page).includes('"ad_certificate"') ? ['ad_certificate'] : [])];
  return [...new Set(list.map((n) => (CONTAINERS[n] || n).replace('#', param ?? '')))];
}
export const setsOf = (page) => [...new Set(rowsOf(page).flatMap((o) => (Array.isArray(o.set) ? o.set : o.set ? [o.set] : [])))];
