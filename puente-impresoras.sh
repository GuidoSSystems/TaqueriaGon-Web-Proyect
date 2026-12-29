#!/usr/bin/env bash
# Puente pasivo bajo demanda para enlazar impresoras Bluetooth (Puerto Serie SPP)
# SOLO actúa cuando el usuario presiona "Enlazar" en Configuración de la web.
# NO hace reconexión automática ni toca Bluetooth por su cuenta.

BASE_DIR="$(cd "$(dirname "$0")" && pwd)"
CMD_FILE="$BASE_DIR/backend/.printer-cmd.json"
HEARTBEAT_FILE="$BASE_DIR/backend/.printer-watcher.json"

CAJA_OBJ="/org/bluez/hci0/dev_DC_0D_51_6D_2A_61"
COCINA_OBJ="/org/bluez/hci0/dev_DC_0D_51_0D_2E_05"
SPP_UUID="00001101-0000-1000-8000-00805f9b34fb"

export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=/run/user/$(id -u)/bus}"

connect_spp() {
  local name="$1"
  local obj="$2"
  echo "[puente-impresoras] Enlazando Puerto Serie de $name ($obj)..."
  timeout 10 gdbus call --session \
    --dest org.blueman.Applet \
    --object-path /org/blueman/Applet \
    --method org.blueman.Applet.ConnectService \
    "$obj" "$SPP_UUID" 2>&1 || true
}

echo "[puente-impresoras] Listo (solo bajo demanda desde Configuración)."

while true; do
  printf '{"ts":%s}\n' "$(date +%s%3N)" > "$HEARTBEAT_FILE" 2>/dev/null || true

  if [ -f "$CMD_FILE" ]; then
    target=$(grep -oE '"target":"(caja|cocina|all)"' "$CMD_FILE" 2>/dev/null | cut -d'"' -f4)
    rm -f "$CMD_FILE" 2>/dev/null || true
    if [ "$target" = "caja" ]; then
      connect_spp "Caja" "$CAJA_OBJ"
    elif [ "$target" = "cocina" ]; then
      connect_spp "Cocina" "$COCINA_OBJ"
    else
      connect_spp "Caja" "$CAJA_OBJ"
      connect_spp "Cocina" "$COCINA_OBJ"
    fi
  fi

  sleep 1
done
