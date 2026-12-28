import { BookOpen, Cable, Clock, Database, Globe, HardDrive, KeyRound, Layers, Network, Router, Server, Shield, Radio, Workflow, Activity, LockKeyhole, Monitor, type LucideIcon } from "lucide-react";

const icons: Record<string, LucideIcon> = {
  ipv4:Network, vlsm:Layers, vlans:Layers, "static-routing":Router, ospf:Router, bgp:Globe, nat:Workflow,
  vdom:Shield, "network-access-control":LockKeyhole, qos:Activity, "firewall-dmz":Shield, dhcp:Server,
  dns:Globe, "active-directory":Database, radius:KeyRound, wifi:Radio, snmp:Activity, "ntp-syslog":Clock,
  "vpn-wan":LockKeyhole, redundancy:Network, ipv6:Network, vulnerabilities:Shield, hardware:HardDrive, netflow:Activity,
};
export function TopicIcon({ id, size=16 }: { id:string; size?:number }) {
  const Icon=icons[id]??BookOpen;
  return <Icon size={size} aria-hidden="true"/>;
}

type Language="fr"|"en";
type DiagramNode={ x:number; y:number; label:string; detail:string; kind:"router"|"switch"|"server"|"client"|"firewall"|"cloud" };
type DiagramLink={ from:number; to:number; label:string; dashed?:boolean; bilateral?:boolean };
type Diagram={ nodes:DiagramNode[]; links:DiagramLink[]; caption:string };
const nodeIcons={router:Router,switch:Network,server:Server,client:Monitor,firewall:Shield,cloud:Globe};

function diagramFor(id:string, lang:Language):Diagram|undefined {
  const t=(fr:string,en:string)=>lang==="fr"?fr:en;
  if(id==="ospf"||id==="static-routing"||id==="bgp") return {
    nodes:[{x:10,y:83,label:"LAN A",detail:"10.1.10.0/24",kind:"client"},{x:158,y:83,label:"R1",detail:id==="bgp"?"AS 65001":"10.255.0.1/30",kind:"router"},{x:358,y:83,label:"R2",detail:id==="bgp"?"AS 65002":"10.255.0.2/30",kind:"router"},{x:510,y:83,label:"LAN B",detail:"10.2.10.0/24",kind:"client"}],
    links:[{from:0,to:1,label:""},{from:1,to:2,label:id==="ospf"?t("OSPF · aire 0","OSPF · area 0"):id==="bgp"?"eBGP":t("Routes statiques","Static routes"),bilateral:true},{from:2,to:3,label:""}],
    caption:id==="ospf"?t("R1 et R2 deviennent voisins sur le réseau de transit et annoncent leurs LAN.","R1 and R2 become neighbors on the transit network and advertise their LANs."):t("Les routeurs échangent le trafic entre deux réseaux distincts.","The routers forward traffic between two separate networks."),
  };
  if(id==="vlans"||id==="wifi") return {
    nodes:[{x:16,y:20,label:t("Utilisateurs","Users"),detail:"VLAN 10",kind:"client"},{x:16,y:150,label:t("Invités","Guests"),detail:"VLAN 20",kind:"client"},{x:250,y:85,label:"SW1",detail:"802.1Q",kind:"switch"},{x:495,y:85,label:id==="wifi"?"AP1":"SW2",detail:"VLAN 10, 20",kind:id==="wifi"?"router":"switch"}],
    links:[{from:0,to:2,label:"Access 10"},{from:1,to:2,label:"Access 20"},{from:2,to:3,label:"Trunk 10, 20",bilateral:true}],
    caption:t("Un trunk transporte plusieurs VLAN. Les ports access affectent chaque poste à un seul VLAN.","A trunk carries multiple VLANs. Access ports assign each endpoint to one VLAN."),
  };
  if(id==="nat"||id==="firewall-dmz") return {
    nodes:[{x:12,y:85,label:"LAN",detail:"10.1.10.0/24",kind:"client"},{x:250,y:85,label:"FW1",detail:"NAT / ACL",kind:"firewall"},{x:500,y:20,label:"WAN",detail:"Internet",kind:"cloud"},{x:500,y:150,label:"DMZ",detail:"10.1.250.0/24",kind:"server"}],
    links:[{from:0,to:1,label:t("Réseau privé","Private network")},{from:1,to:2,label:id==="nat"?"PAT":t("Sortie autorisée","Allowed outbound")},{from:1,to:3,label:"HTTPS"}],
    caption:t("Le pare-feu applique les règles entre LAN, WAN et DMZ. Le NAT traduit les adresses selon la politique.","The firewall applies rules between LAN, WAN and DMZ. NAT translates addresses according to policy."),
  };
  if(id==="dhcp"||id==="dns"||id==="radius"||id==="active-directory"||id==="network-access-control") return {
    nodes:[{x:12,y:83,label:"PC1",detail:id==="dhcp"?"DHCP":t("Client","Client"),kind:"client"},{x:250,y:83,label:"GW / SW1",detail:"10.1.10.1",kind:"switch"},{x:500,y:83,label:id==="dhcp"?"DHCP":id==="dns"?"DNS":id==="active-directory"?"AD DS":"RADIUS",detail:"10.1.60.10",kind:"server"}],
    links:[{from:0,to:1,label:id==="radius"||id==="network-access-control"?"802.1X":t("Requête","Request"),bilateral:true},{from:1,to:2,label:id==="dhcp"?t("Relais DHCP","DHCP relay"):id==="dns"?"DNS":id==="active-directory"?"AD / DNS":"RADIUS",bilateral:true}],
    caption:t("Le client utilise les services réseau déclarés. Vérifiez le chemin, les règles et la réponse du serveur.","The client uses the configured network services. Verify the path, rules and server response."),
  };
  if(id==="vdom") return {
    nodes:[{x:12,y:83,label:"WAN",detail:"Internet",kind:"cloud"},{x:158,y:83,label:"root",detail:"VDOM",kind:"firewall"},{x:358,y:83,label:"AG01",detail:"VDOM",kind:"firewall"},{x:510,y:83,label:"LAN",detail:"10.1.0.0/16",kind:"client"}],
    links:[{from:0,to:1,label:""},{from:1,to:2,label:"Inter-VDOM /30",bilateral:true},{from:2,to:3,label:""}],
    caption:t("Deux domaines virtuels dans le même FortiGate, reliés par un lien interne. Chaque domaine a ses routes et politiques.","Two virtual domains in one FortiGate, connected by an internal link. Each domain has its own routes and policies."),
  };
  if(id==="redundancy") return {
    nodes:[{x:100,y:83,label:"SW1",detail:"Gi1/0/1-2",kind:"switch"},{x:420,y:83,label:"SW2",detail:"Gi1/0/1-2",kind:"switch"}],
    links:[{from:0,to:1,label:"LACP / Po1",bilateral:true}],
    caption:t("Un agrégat logique LACP représente plusieurs interfaces physiques. STP et VRRP couvrent d'autres besoins de redondance.","An LACP logical bundle represents several physical interfaces. STP and VRRP address other redundancy requirements."),
  };
  if(id==="vpn-wan") return {
    nodes:[{x:10,y:85,label:t("Site A","Site A"),detail:"10.1.0.0/16",kind:"client"},{x:158,y:85,label:"FW-A",detail:"WAN A",kind:"firewall"},{x:358,y:85,label:"FW-B",detail:"WAN B",kind:"firewall"},{x:510,y:85,label:t("Site B","Site B"),detail:"10.2.0.0/16",kind:"client"}],
    links:[{from:0,to:1,label:""},{from:1,to:2,label:"IPsec",dashed:true,bilateral:true},{from:2,to:3,label:""}],
    caption:t("Le tunnel relie deux réseaux privés distincts. Les deux pare-feux doivent avoir des routes et des politiques compatibles.","The tunnel connects two distinct private networks. Both firewalls need compatible routes and policies."),
  };
}

const width=112, height=62;

function DiagramGraphic({diagram,id,mobile=false}: {diagram:Diagram;id:string;mobile?:boolean}) {
  const columns = [...new Set(diagram.nodes.map(node=>node.x))].sort((a,b)=>a-b);
  const nodes=mobile?diagram.nodes.map(node=>{
    const group=diagram.nodes.filter(item=>item.x===node.x).sort((a,b)=>a.y-b.y);
    const x=group.length===1 ? 104 : 20+group.indexOf(node)*168;
    return {...node,x,y:16+columns.indexOf(node.x)*103};
  }):diagram.nodes;
  const top=mobile?0:Math.min(...nodes.map(node=>node.y))-30;
  const bottom=Math.max(...nodes.map(node=>node.y+height))+20;
  const markerId=`arrow-${id}-${mobile?"mobile":"desktop"}`;
  return <svg className={mobile?"docs-diagram-mobile":"docs-diagram-desktop"} viewBox={`0 ${top} ${mobile?320:640} ${bottom-top}`} role="img" aria-label={diagram.caption}>
    <defs><marker id={markerId} markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto-start-reverse"><path d="M0 0 L6 3 L0 6Z" fill="currentColor"/></marker></defs>
    {diagram.links.map((link,index)=>{
      const a=nodes[link.from],b=nodes[link.to];
      const x1=mobile?a.x+width/2:a.x+width, y1=mobile?a.y+height:a.y+height/2;
      const x2=mobile?b.x+width/2:b.x, y2=mobile?b.y:b.y+height/2;
      const middle=mobile?(y1+y2)/2:(x1+x2)/2;
      const d=mobile?`M${x1} ${y1} V${middle} H${x2} V${y2}`:`M${x1} ${y1} H${middle} V${y2} H${x2}`;
      const labelX=mobile?(x1===x2?x1+8:(x1+x2)/2):middle;
      return <g key={index} className="docs-diagram-link"><path d={d} strokeDasharray={link.dashed?"6 4":undefined} markerEnd={`url(#${markerId})`} markerStart={link.bilateral?`url(#${markerId})`:undefined}/>{link.label&&<text x={labelX} y={mobile?middle-5:Math.min(y1,y2)-8} textAnchor={mobile&&x1===x2?"start":"middle"}>{link.label}</text>}</g>;
    })}
    {nodes.map((node,index)=>{const Icon=nodeIcons[node.kind];return <g key={index} transform={`translate(${node.x},${node.y})`}><rect width={width} height={height} className="docs-diagram-node"/><Icon x={9} y={9} size={19} className="docs-diagram-symbol"/><text x={35} y={23} className="docs-diagram-name">{node.label}</text><text x={9} y={47} className="docs-diagram-detail">{node.detail}</text></g>;})}
  </svg>;
}

export function TopicDiagram({ id, language }: { id:string; language:Language }) {
  const diagram=diagramFor(id,language);
  if(!diagram)return null;
  return <figure className="docs-diagram" aria-label={diagram.caption}>
    <DiagramGraphic diagram={diagram} id={id}/>
    <DiagramGraphic diagram={diagram} id={id} mobile/>
    <figcaption><Cable size={14}/>{diagram.caption}</figcaption>
  </figure>;
}
