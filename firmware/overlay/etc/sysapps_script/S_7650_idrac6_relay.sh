#!/bin/sh
# The console relay of the web pages (docs/console.md): WebSocket over TLS on its own port (5901 unless set
# otherwise in /flash/data0/idrac6/relay-port), to avct_server on the console port. Started after appweb by
# postinit; runs again 5 s after it stops. The port in use is in /tmp/idrac6-relay.json, which the web server
# serves as /public/relay.json.

RELAY=/usr/local/bin/idrac6-relay
A=/avct/sbin
DATA=/flash/data0/idrac6
DELL_PORTS="for n in gui_int_http_port gui_int_https_port pm_int_ssh_port pm_int_telnet_port rp_int_apcp_port pm_int_remote_syslog_udp; do $A/aim_config_get_int \$n; echo; done"
POLICY="echo \$($A/aim_config_get_bool vkvm_bool_enabled) \$($A/aim_config_get_bool firewall_bool_net_block_enabled) \$($A/aim_config_get_str firewall_str_net_block_addr) \$($A/aim_config_get_str firewall_str_net_block_mask)"

keep() {
	while :; do
		"$@"
		sleep 5
	done
}

start() {
	stop
	mkdir -p $DATA
	keep $RELAY --syslog --cert /etc/certs/host.cert --key /etc/certs/host.key \
		--kvm-port-cmd "$A/aim_config_get_int rp_int_apcp_port" --web-port-cmd "$A/aim_config_get_int gui_int_https_port" \
		--port-file $DATA/relay-port --status-file /tmp/idrac6-relay.json \
		--dell-ports-cmd "$DELL_PORTS" --policy-cmd "$POLICY" --moved-cmd "/etc/sysapps_script/S_7650_idrac6_relay.sh moved" \
		</dev/null >/dev/null 2>&1 &
	echo $! > /var/run/idrac6-relay.pid
}

# moved PORT: the relay left PORT to a service of Dell's that was set to it (RACADM knows nothing of the relay).
# Dell restarted that service while the relay held the port, so it may have failed: start it again, with
# Dell's own script, if nothing listens on the port.
moved() {
	sleep 2
	netstat -ltn 2>/dev/null | grep -q ":$1 " && return 0
	s=
	[ "$($A/aim_config_get_int pm_int_ssh_port)" = "$1" ] && s=S_7020_sshd.sh
	[ "$($A/aim_config_get_int pm_int_telnet_port)" = "$1" ] && s=S_7015_telnetd_app.sh
	[ "$($A/aim_config_get_int gui_int_http_port)" = "$1" ] && s=S_7600_appweb.sh
	[ "$($A/aim_config_get_int gui_int_https_port)" = "$1" ] && s=S_7600_appweb.sh
	[ "$($A/aim_config_get_int rp_int_apcp_port)" = "$1" ] && s=S_4000_RemotePresence.sh
	[ -n "$s" ] || return 0
	logger -t idrac6-relay "port $1 left to a service of Dell's that does not listen: $s restart"
	/etc/sysapps_script/$s restart
}

stop() {
	for f in /var/run/idrac6-relay.pid; do
		[ -f $f ] && kill `cat $f` 2>/dev/null
		rm -f $f
	done
	killall idrac6-relay 2>/dev/null
	return 0
}

case "$1" in
	start) start ;;
	stop) stop ;;
	restart) start ;;
	moved) [ -n "$2" ] && moved "$2" ;;
	*) echo "usage: $0 start|stop|restart|moved PORT" ;;
esac
