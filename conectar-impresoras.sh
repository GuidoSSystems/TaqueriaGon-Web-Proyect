#!/usr/bin/env bash
set -e
# Enlaza las 2 impresoras térmicas Bluetooth 58mm:
# Caja   -> /dev/rfcomm0 (DC:0D:51:6D:2A:61)
# Cocina -> /dev/rfcomm1 (DC:0D:51:0D:2E:05)
sudo rfcomm release all 2>/dev/null || true
sudo rfcomm bind 0 DC:0D:51:6D:2A:61 1 || true
sudo rfcomm bind 1 DC:0D:51:0D:2E:05 1 || true
sudo chmod 666 /dev/rfcomm0 /dev/rfcomm1 2>/dev/null || true
rfcomm -a
