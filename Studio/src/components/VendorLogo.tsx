import type { ReactNode } from "react";
import cisco from "../assets/vendors/cisco.svg";
import fortinet from "../assets/vendors/fortinet.svg";
import ubiquiti from "../assets/vendors/ubiquiti.svg";
import tplink from "../assets/vendors/tplink.svg";
import mikrotik from "../assets/vendors/mikrotik.svg";
import huawei from "../assets/vendors/huawei.svg";
import juniper from "../assets/vendors/junipernetworks.svg";
import alcatel from "../assets/vendors/alcatel.png";
import h3c from "../assets/vendors/h3c.png";
import aruba from "../assets/vendors/aruba.png";

const logos: Record<string, { src: string; tone: "mono" | "color" | "white"; name: string }> = {
  cisco: { src: cisco, tone: "mono", name: "Cisco" },
  fortinet: { src: fortinet, tone: "mono", name: "Fortinet" },
  unifi: { src: ubiquiti, tone: "mono", name: "Ubiquiti" },
  omada: { src: tplink, tone: "mono", name: "TP-Link" },
  mikrotik: { src: mikrotik, tone: "mono", name: "MikroTik" },
  huawei: { src: huawei, tone: "mono", name: "Huawei" },
  juniper: { src: juniper, tone: "mono", name: "Juniper Networks" },
  alcatel: { src: alcatel, tone: "color", name: "Alcatel-Lucent Enterprise" },
  h3c: { src: h3c, tone: "color", name: "H3C" },
  aruba: { src: aruba, tone: "white", name: "HPE Aruba Networking" },
};

/** A local, fixed-size mark identifies the manufacturer without changing the layout. */
export function VendorLogo({ vendor, fallback = null }: { vendor: string; fallback?: ReactNode }) {
  if (!Object.hasOwn(logos, vendor)) return fallback;
  const logo = logos[vendor];
  return <span className={`vendor-logo vendor-logo-${logo.tone} vendor-logo-${vendor}`} title={logo.name} aria-hidden="true"><img src={logo.src} alt="" draggable={false}/></span>;
}
