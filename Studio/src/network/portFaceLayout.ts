import type { Device, Port } from "./model.ts";
import { getGenericPortLayout } from "./portLayouts.ts";

export interface FacePort {
  port: Port;
  number: number;
  column: number;
  uplink: boolean;
  bankStart: boolean;
}

/** Front-panel geometry is shared by the canvas and its automatic layout. */
export function deviceFaceLayout(device: Device) {
  const ports = device.ports;
  const generic = getGenericPortLayout(device);
  const catalyst = device.model === "Catalyst C9200L-24T-4G" && ports.length === 28 &&
    ports.slice(24).every((port, index) => port.name === `GigabitEthernet1/1/${index + 1}`);
  const genericUplinks = generic && generic.count + generic.uplinkCount === ports.length ? generic.uplinkCount : 0;
  const uplinkCount = catalyst ? 4 : device.kind === "switch" ? genericUplinks : 0;
  const mainCount = ports.length - uplinkCount;
  const mainColumns = Math.max(1, device.kind === "switch" && mainCount > 10
    ? mainCount > 32 ? 24 : Math.ceil(mainCount / 2)
    : Math.min(12, mainCount));
  const rowCount = Math.max(1, Math.ceil(mainCount / mainColumns));
  const uplinkColumns = Math.ceil(uplinkCount / rowCount);
  const columns = mainColumns + uplinkColumns;
  const rows: FacePort[][] = Array.from({ length: rowCount }, (_, row) => {
    const main = ports.slice(row * mainColumns, Math.min(mainCount, (row + 1) * mainColumns));
    const uplinks = ports.slice(mainCount + row * uplinkColumns, mainCount + (row + 1) * uplinkColumns);
    return [
      ...main.map((port, i) => ({ port, number: row * mainColumns + i + 1, column: i + 1, uplink: false, bankStart: mainColumns >= 12 && i > 0 && i % 6 === 0 })),
      ...uplinks.map((port, i) => ({ port, number: mainCount + row * uplinkColumns + i + 1, column: mainColumns + i + 1, uplink: true, bankStart: i === 0 })),
    ];
  });
  const sidePanel = device.kind === "switch" && rowCount > 1;
  const width = Math.max(190, columns * 22 + 24 + Math.floor((mainColumns - 1) / 6) * 4 + (uplinkCount ? 8 : 0) + (sidePanel ? 48 : 0));
  return { rows, columns, width, sidePanel, height: Math.max(168, 92 + rowCount * 38) };
}
