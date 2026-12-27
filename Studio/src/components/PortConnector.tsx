import type { Medium } from "../network/physical";

export function PortConnector({ medium }: { medium: Medium | "sfp" }) {
  return (
    <svg className="port-connector" viewBox="0 0 24 20" aria-hidden="true">
      {medium === "wireless" ? (
        <g fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
          <path d="M3 7a14 14 0 0 1 18 0M6 10a9 9 0 0 1 12 0M9 13a4.5 4.5 0 0 1 6 0"/>
          <circle cx="12" cy="16" r="1" fill="currentColor"/>
        </g>
      ) : medium === "fiber" || medium === "dac" || medium === "sfp" ? (
        <g>
          <path d="M2 3h20v14H2z" fill="#75838c" stroke="#a9b5bd" strokeWidth="1"/>
          <path d="M4 5h16v10H4z" fill="#131c26" stroke="#485761" strokeWidth=".7"/>
          {medium === "fiber" ? (
            <g fill="#d5e6f4" stroke="#708599">
              <circle cx="8" cy="10" r="2.3"/>
              <circle cx="16" cy="10" r="2.3"/>
            </g>
          ) : medium === "dac" ? <path d="M7 10h10" stroke="#b4c9e3" strokeWidth="3"/> : <path d="M6 8h12v4H6z" fill="#26323d" stroke="#798996"/>}
          <path d="M3 16h18" stroke="#47565f" strokeWidth=".7"/>
        </g>
      ) : (
        <g>
          <path d="M2 3h20v12h-6v3H8v-3H2z" fill="#0a1018" stroke="#8c9dad" strokeLinejoin="round"/>
          <path d="M5 5v5m2-5v5m2-5v5m2-5v5m2-5v5m2-5v5m2-5v5m2-5v5" stroke="#c5a96c" strokeWidth="1.1" strokeLinecap="round"/>
        </g>
      )}
    </svg>
  );
}
