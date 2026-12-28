export const guideProcedures: Record<string, {fr:string[];en:string[]; checks:string[]}> = {
  ospf: {
    fr:["Créez deux routeurs et reliez leurs interfaces de transit. Attribuez 10.255.0.1/30 à R1 et 10.255.0.2/30 à R2.","Dans les réglages OSPF de chaque routeur, activez le protocole. Choisissez un identifiant unique pour chaque routeur et un numéro de processus local.","Activez les interfaces participantes et indiquez l’aire 0 pour le transit. Pour annoncer les LAN, ajoutez leurs interfaces participantes et vérifiez ensuite sur le matériel le besoin de rendre les interfaces LAN passives.","Générez le script, vérifiez les interfaces et le routage, puis testez les voisins et les réseaux distants en laboratoire."],
    en:["Create two routers and connect their transit interfaces. Assign 10.255.0.1/30 to R1 and 10.255.0.2/30 to R2.","Enable OSPF in each router's settings. Choose a unique router ID and a local process number.","Enable participating interfaces and set area 0 on the transit link. To advertise LANs, include their interfaces and check on the hardware whether LAN interfaces should be passive.","Generate the script, verify interfaces and routing, then test neighbors and remote networks in a lab."],
    checks:["show ip ospf neighbor","show ip route ospf","show ip interface brief"]
  },
  vlans: {
    fr:["Déclarez les VLAN 10 et 20 dans chaque switch qui les transporte.","Sélectionnez les ports des postes et choisissez le mode Access avec leur VLAN. Utilisez l’édition groupée pour configurer plusieurs ports ensemble.","Reliez les switches et sélectionnez Trunk. Autorisez les VLAN 10 et 20 aux deux extrémités, avec le même VLAN natif.","Pour permettre des communications entre VLAN, ajoutez des passerelles distinctes sur un équipement de couche 3 et les règles de filtrage adaptées."],
    en:["Declare VLANs 10 and 20 on every switch that carries them.","Select endpoint ports and set Access mode with their VLAN. Use batch editing for multiple ports.","Connect the switches and select Trunk. Allow VLANs 10 and 20 on both ends with the same native VLAN.","For inter-VLAN communication, add separate gateways on a layer 3 device and suitable filtering rules."],
    checks:["show vlan brief","show interfaces trunk","show interfaces switchport"]
  },
  dhcp: {
    fr:["Réservez un sous-réseau dédié, par exemple 10.1.10.0/24, avec une passerelle 10.1.10.1.","Dans le pool DHCP, réservez les adresses des équipements fixes. Choisissez une plage de clients, le masque, la passerelle et le DNS.","Si le serveur est dans un VLAN différent, renseignez son adresse dans le réglage de relais DHCP sur l’interface de passerelle.","Vérifiez qu’un client reçoit un bail, une passerelle correcte et un serveur DNS accessible."],
    en:["Reserve a dedicated subnet, for example 10.1.10.0/24, with gateway 10.1.10.1.","In the DHCP pool, reserve static equipment addresses. Choose the client range, mask, gateway and DNS.","If the server is in another VLAN, enter its address in the DHCP relay setting on the gateway interface.","Confirm that a client receives a lease, the correct gateway and a reachable DNS server."],
    checks:["show ip dhcp binding","show ip dhcp pool","ipconfig /all"]
  },
  "firewall-dmz": {
    fr:["Créez un réseau séparé pour le LAN, la DMZ et le WAN. Attribuez chaque interface à sa zone.","Déclarez les objets représentant réseaux, hôtes et services.","Définissez une règle pour chaque flux nécessaire. Par exemple, HTTPS depuis le WAN vers le serveur publié en DMZ, avec la publication VIP si nécessaire.","Testez un flux autorisé et un flux refusé. Vérifiez le chemin retour, les journaux et la journalisation des règles."],
    en:["Create separate LAN, DMZ and WAN networks. Assign interfaces to the appropriate zones.","Declare objects representing networks, hosts and services.","Define a policy for each required flow, for example HTTPS from WAN to a published DMZ server, with a VIP if needed.","Test an allowed and a denied flow. Check the return path, logs and policy logging."],
    checks:[]
  },
  "vpn-wan": {
    fr:["Créez deux sites avec des sous-réseaux distincts et renseignez les interfaces WAN de chaque pare-feu.","Indiquez les passerelles distantes et les réseaux locaux et distants. Utilisez des paramètres IKE et IPsec compatibles entre les deux extrémités.","Ajoutez les routes vers les réseaux distants, ainsi que les règles permettant les flux autorisés. Renseignez les secrets sur les équipements.","Vérifiez l’établissement du tunnel, le routage et la communication entre deux hôtes. Testez également la coupure du WAN si une redondance est prévue."],
    en:["Create two sites with distinct subnets and configure the WAN interfaces of each firewall.","Enter remote gateways, local and remote networks. Use compatible IKE and IPsec settings at both ends.","Add routes to remote networks and policies for authorized traffic. Enter secrets on the devices.","Verify tunnel establishment, routing and communication between two hosts. Also test WAN failure if redundancy is planned."],
    checks:[]
  },
  nat: {
    fr:["Identifiez les interfaces internes et externes, puis renseignez les adresses et la route par défaut.","Définissez les sources privées autorisées et le mode de traduction. Sur Cisco, vérifiez les rôles NAT inside et outside ainsi que la liste d’accès utilisée.","Sur un pare-feu, vérifiez le NAT source dans la politique de sortie. Pour une publication entrante, utilisez le mécanisme approprié et une règle dédiée.","Testez le trafic depuis un hôte interne et contrôlez les traductions sur l’équipement."],
    en:["Identify internal and external interfaces, then configure addresses and the default route.","Define allowed private sources and the translation mode. On Cisco, check NAT inside and outside roles and the access list.","On a firewall, check source NAT in the outbound policy. For inbound publishing, use the appropriate mechanism and a dedicated rule.","Test traffic from an internal host and inspect translations on the device."],
    checks:["show ip nat translations","show ip nat statistics"]
  },
};
