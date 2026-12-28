export interface CollectorSettings {
  bind: string;
  flowPort: number;
  syslogPort: number;
  senders: string;
}

function unicast(value: string) {
  const parts = value.split(".");
  return parts.length === 4 && parts.every(p => /^(0|[1-9]\d{0,2})$/.test(p) && Number(p) <= 255) &&
    Number(parts[0]) > 0 && Number(parts[0]) < 224 && value !== "255.255.255.255";
}

/** Produces instructions only. No command is executed by the application. */
export function collectorGuide(settings: CollectorSettings): string {
  const { bind, flowPort, syslogPort } = settings;
  if (!unicast(bind)) throw new Error("Saisissez une IPv4 locale unicast pour le collecteur.");
  if (![flowPort, syslogPort].every(p => Number.isInteger(p) && p >= 1024 && p <= 65535) || flowPort === syslogPort)
    throw new Error("Choisissez deux ports UDP distincts entre 1024 et 65535.");
  const senders = [...new Set(settings.senders.split(/[\s,]+/).filter(Boolean))];
  if (!senders.length || senders.length > 256 || !senders.every(unicast))
    throw new Error("Saisissez de 1 à 256 IPv4 sources valides.");
  return [
    "# Collecte réseau — guide de préparation",
    "",
    "Ce guide ne lance aucune commande. Vérifiez les adresses locales et les règles de sécurité avant utilisation.",
    "",
    "## Paramètres",
    `- Adresse d’écoute locale : ${bind}`,
    `- NetFlow UDP : ${flowPort}`,
    `- Syslog UDP : ${syslogPort}`,
    "- Sources déclarées :",
    ...senders.map(ip => `  - ${ip}`),
    "",
    "## Debian — capture NetFlow en premier plan",
    "Vérifiez que l’adresse figure sur une interface locale avec ip address. Vérifiez les services déjà à l’écoute avec ss -lun. Le paquet peut installer des services selon la distribution. Vérifiez-les avant de lancer une seconde instance.",
    "",
    "```sh",
    "sudo apt-get update",
    "sudo apt-get install nfdump",
    "umask 077",
    'mkdir -p "$HOME/network-studio-flows"',
    `nfcapd -C none -4 -b ${bind} -p ${flowPort} -w "$HOME/network-studio-flows"`,
    "```",
    "Lancez nfcapd avec un compte dédié disposant des droits d’écriture. Ctrl+C arrête cette capture. Configurez les exporteurs pour envoyer les flux à cette adresse et à ce port. Le guide ne configure pas les exporteurs.",
    "",
    "Dans un autre terminal, après rotation des fichiers :",
    "```sh",
    'nfdump -R "$HOME/network-studio-flows" -c 10',
    "```",
    "Prévoyez une rétention, une surveillance de l’espace disque et des sauvegardes adaptées. Cette commande ne configure aucun service permanent.",
    "",
    "## Graylog — entrée Syslog UDP",
    "1. Ouvrez System > Inputs. Choisissez Syslog UDP et sélectionnez le nœud qui possède l’adresse locale.",
    `2. Saisissez ${bind} comme Bind address et ${syslogPort} comme Port. Donnez un nom explicite à l’entrée.`,
    "3. Lancez l’entrée après vérification des ports. Configurez les sources pour envoyer leurs journaux à cette destination.",
    "4. Vérifiez les messages reçus et leur champ source. Comparez les sources avec la liste déclarée ci-dessus.",
    "5. Limitez les règles du pare-feu aux sources déclarées. La liste de ce guide ne crée aucune règle. UDP ne garantit ni livraison ni authentification. Utilisez un réseau de gestion protégé.",
    "",
    "## Graylog — NetFlow",
    "Une entrée Syslog ne décode pas NetFlow. Pour une collecte directe, créez une entrée NetFlow UDP distincte avec une adresse et un port disponibles. N’utilisez pas le même couple adresse/port que nfcapd. Vérifiez les versions de flux prises en charge par votre installation.",
    "",
    "## Références",
    "- https://manpages.debian.org/bookworm/nfdump/nfcapd.1.en.html",
    "- https://manpages.debian.org/bookworm/nfdump/nfdump.1.en.html",
    "- https://go2docs.graylog.org/current/getting_in_log_data/syslog_inputs.html",
    "- https://go2docs.graylog.org/current/getting_in_log_data/netflow_input.htm",
    "",
  ].join("\n");
}
