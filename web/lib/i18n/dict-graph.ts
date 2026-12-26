import type { WheelLinkType } from "../wheel";
import type { LocString } from "./locales";

/**
 * Owned by the graph canvas area. Extend with graph-specific strings only.
 * Branch, type, subtype, and glyph-shape names are exported as small typed
 * maps so graph components can render both locales without touching the
 * shared labels.ts.
 */
export const GRAPH_DICT = {
  graphHint: {
    nl: "Netwerk van Nederlandse overheidsorganisaties. Gebruik de pijltjestoetsen om te bladeren, Enter om te openen en Escape om te wissen.",
    en: "Network of Dutch government organizations. Use the arrow keys to browse, Enter to open and Escape to clear.",
  },
  graphInstructions: {
    nl: "De grafiek toont de staat als ringen rond de Grondwet: hoe verder naar buiten, hoe zelfstandiger het orgaan. De buitenste cirkel zijn de kiesgerechtigden. Klik een orgaan om het te selecteren: de kaart draait tot het bovenaan staat, zijn naam, zijn verbindingen en zijn pad naar de kiesgerechtigden lichten op waar ze staan en het beeld zoomt erop in. Een blokje stippen is een groep organen onder één orgaan: klik erop om het uit te klappen; klik ernaast om het weer in te klappen. Klik een ring of sector om die te selecteren. Pijltjestoetsen verplaatsen de selectie, Enter opent de organisatie, Escape wist de selectie. De blokhaken draaien de kaart, plus en min zoomen, nul herstelt het beeld. Slepen buiten de buitenste ring draait de kaart als een knop.",
    en: "The graph shows the state as rings around the constitution: the farther out, the more autonomous the body. The outer circle is the electorate. Click a body to select it: the map turns until it sits at the top, its name, its connections and its path to the electorate light up where they are, and the view zooms in on them. A block of dots is a group of bodies under one body: click it to unpack it, click beside it to fold it again. Click a ring or sector to select it. Arrow keys move the selection, Enter opens the organization, Escape clears the selection. The bracket keys turn the map, plus and minus zoom, zero resets the view. Dragging outside the outer ring turns the map like a dial.",
  },
  coreTitle: {
    nl: "Grondwet",
    en: "Constitution",
  },
  coreSubtitle: {
    nl: "en Statuut",
    en: "and Charter",
  },
  turnToggle: {
    nl: "Kaart draait mee naar de selectie",
    en: "Map turns to the selection",
  },
  clusterTip: {
    nl: "{n} organen onder {parent}",
    en: "{n} bodies under {parent}",
  },
  clusterOversightTip: {
    nl: "{n} gemeenten onder toezicht van {parent}",
    en: "{n} municipalities overseen by {parent}",
  },
  clusterSubtypeTip: {
    nl: "{n} {plural}",
    en: "{n} {plural}",
  },
  pluralVeiligheidsregio: {
    nl: "veiligheidsregio's",
    en: "safety regions",
  },
  pluralSamenwerkingsverband: {
    nl: "samenwerkingsverbanden",
    en: "joint arrangements",
  },
  pluralOther: {
    nl: "organen",
    en: "bodies",
  },
  clusterOpenHint: {
    nl: "Klik om uit te klappen",
    en: "Click to unpack",
  },
  clusterCloseHint: {
    nl: "Klik om in te klappen",
    en: "Click to fold",
  },
  clusterStatus: {
    nl: "{label} uitgeklapt.",
    en: "{label} unpacked.",
  },
  chamberSeats: {
    nl: "{total} zetels, meerderheid bij {majority}",
    en: "{total} seats, majority at {majority}",
  },
  detailsTitle: { nl: "Details", en: "Details" },
  detailsEmpty: {
    nl: "Kies een orgaan, een blokje stippen of een fractie in de grafiek. De details verschijnen hier.",
    en: "Pick a body, a block of dots or a party group in the graph to see its details here.",
  },
  detailsClear: { nl: "Wissen", en: "Clear" },
  detailsRelations: { nl: "Verbindingen", en: "Connections" },
  detailsPathToVoters: { nl: "Pad naar de kiesgerechtigden", en: "Path to the electorate" },
  detailsMembers: { nl: "Organen in deze groep", en: "Bodies in this group" },
  detailsFracties: { nl: "Fracties", en: "Party groups" },
  detailsFractieChip: { nl: "Fractie", en: "Party group" },
  detailsSeatsTotal: { nl: "{total} zetels", en: "{total} seats" },
  detailsMajority: { nl: "meerderheid bij {n}", en: "majority at {n}" },
  detailsSeatsOf: { nl: "{n} van {total} zetels", en: "{n} of {total} seats" },
  detailsOtherChamber: { nl: "In de andere Kamer", en: "In the other chamber" },
  detailsPartyPage: { nl: "Partijpagina", en: "Party page" },
  detailsNoSeatOrder: {
    nl: "De Kamers publiceren geen zetelnummer per lid; de zetels staan per fractie op volgorde van grootte.",
    en: "Neither chamber publishes a seat number per member; seats are ordered by party group size.",
  },
  detailsMore: { nl: "en {n} meer", en: "and {n} more" },
  detailsOpenGroup: { nl: "Uitklappen", en: "Unpack" },
  detailsFoldGroup: { nl: "Inklappen", en: "Fold" },
  detailsSectorBodies: { nl: "{n} organen", en: "{n} bodies" },
  parentOf: {
    nl: "onder {parent}",
    en: "under {parent}",
  },
  sectorStatus: {
    nl: "{name} geselecteerd, {n} organisaties.",
    en: "{name} selected, {n} organizations.",
  },
  noSelection: {
    nl: "Geen organisatie geselecteerd.",
    en: "No organization selected.",
  },
  hubStatus: {
    nl: "{name}, de kiesgerechtigden van Nederland.",
    en: "{name}, the electorate of the Netherlands.",
  },
  connections: {
    nl: "{n} verbindingen",
    en: "{n} connections",
  },
  connectionsOne: {
    nl: "1 verbinding",
    en: "1 connection",
  },
  connectionAria: {
    nl: "Verbindingen van {name}",
    en: "Connections of {name}",
  },
  listTitle: {
    nl: "Lijst van organisaties",
    en: "Organization list",
  },
  edgeOut: {
    nl: "{verb} {neighbour}",
    en: "{verb} {neighbour}",
  },
  edgeIn: {
    nl: "{neighbour} {verb} dit orgaan",
    en: "{neighbour} {verb} this body",
  },
  sectorLegendTitle: {
    nl: "Sectoren",
    en: "Sectors",
  },
  entityLegendTitle: {
    nl: "Entiteiten",
    en: "Entities",
  },
  relationshipLegendTitle: {
    nl: "Relaties",
    en: "Relationships",
  },
  relationshipLegendHint: {
    nl: "Lijnen verschijnen pas als je een organisatie kiest.",
    en: "Lines appear only when you pick an organisation.",
  },
  shapeShield: { nl: "Ministerie", en: "Ministry" },
  shapeHex: { nl: "Agentschap", en: "Agency" },
  shapeOctagon: { nl: "Inspectie, samenwerking", en: "Inspectorate, partnership" },
  shapeCapsule: { nl: "Zbo of rwt", en: "Arm's-length body" },
  shapeDiamond: { nl: "Rechtspraak", en: "Court" },
  shapeStar: { nl: "Hoog College", en: "High Council" },
  shapeTriangle: { nl: "Advies", en: "Advisory" },
  shapeSeat: { nl: "Gekozen orgaan", en: "Elected body" },
  shapeDot: { nl: "Gemeente", en: "Municipality" },
  shapeSquare: { nl: "Provincie", en: "Province" },
  shapeTriangleDown: { nl: "Waterschap", en: "Water board" },
  shapePentagon: { nl: "Veiligheidsregio", en: "Safety region" },
  shapeSmallDot: { nl: "Commissie", en: "Committee" },
  zoomIn: {
    nl: "Inzoomen",
    en: "Zoom in",
  },
  zoomOut: {
    nl: "Uitzoomen",
    en: "Zoom out",
  },
  zoomReset: {
    nl: "Beeld herstellen",
    en: "Reset view",
  },
  selectionDetails: {
    nl: "Details van de geselecteerde organisatie",
    en: "Details of the selected organization",
  },
  viewToggleGroup: {
    nl: "Weergave van de grafiek",
    en: "Graph view",
  },
  // App shell and canvas chrome on phones and tablets.
  languageGroup: { nl: "Taal", en: "Language" },
  languageSwitchToEn: { nl: "Schakel naar Engels (English)", en: "Switch to English" },
  languageSwitchToNl: { nl: "Schakel naar Nederlands", en: "Switch to Dutch (Nederlands)" },
  footerNav: { nl: "Voettekst", en: "Footer" },
  canvasExpand: { nl: "Grafiek op volledig scherm", en: "Show the graph full screen" },
  wheelAria: {
    nl: "De Nederlandse overheid als wiel: de Grondwet in het midden, de landelijke organen in vier machten, de decentrale overheden en het Koninkrijk eromheen, de kiesgerechtigden als rand.",
    en: "The Dutch state as a wheel: the constitution in the centre, national bodies in four branches, decentral government and the Kingdom around them, the voters as the rim.",
  },
  wheelVoters: { nl: "Kiesgerechtigden", en: "Voters" },
  wheelCoreSub: { nl: "en Statuut", en: "and Charter" },
  wheelReset: { nl: "Passend maken", en: "Fit" },
  wheelZoomIn: { nl: "Inzoomen", en: "Zoom in" },
  wheelZoomOut: { nl: "Uitzoomen", en: "Zoom out" },
  wheelRow: { nl: "Verbindingen van de selectie", en: "Connections of the selection" },
  wheelRoute: { nl: "Route", en: "Route" },
  wheelRouteTitle: { nl: "Hoe is dit orgaan verbonden met een ander?", en: "How is this body connected to another?" },
  wheelRoutePick: { nl: "Kies het andere orgaan", en: "Pick the other body" },
  wheelRouteNone: { nl: "Geen korte verbinding in de gegevens met {name}", en: "No short connection in the data with {name}" },
  wheelRouteClose: { nl: "Route sluiten", en: "Close the route" },
  wheelUndated: { nl: "datum onbekend", en: "date unknown" },
  wheelSince: { nl: "sinds {date}", en: "since {date}" },
  wheelBodies: { nl: "{n} organen", en: "{n} bodies" },
  wheelSeats: { nl: "{n} zetels", en: "{n} seats" },
  wheelLinks: { nl: "{n} verbindingen", en: "{n} connections" },
  wheelHint: {
    nl: "De staat als wiel. Gebruik de pijltjestoetsen om te bladeren, Enter om te openen en Escape om te wissen.",
    en: "The state as a wheel. Use the arrow keys to browse, Enter to open and Escape to clear.",
  },
  wheelInstructions: {
    nl: "Het wiel toont de Grondwet in het midden, de landelijke organen in vier machten eromheen, daarbuiten de decentrale overheden en het Koninkrijk, en de kiesgerechtigden als rand. De Tweede en Eerste Kamer staan er als hun zaal: elke stoel is een Kamerlid, met de voorzitter en de regeringsbank erbij. Klik een orgaan of een stoel om die te selecteren: zijn verbindingen worden getekend. Dubbelklik om dichterbij te komen. Pijl rechts en links bladeren door de organen, pijl omlaag en omhoog door de stoelen van de Kamer die geselecteerd is, Home en End springen naar het eerste en laatste. T en Shift+T lopen langs de verbindingen van de selectie en Enter volgt er een. R zoekt de route naar een ander orgaan, dat je met de pijltjes kiest; Escape sluit de route. Zonder gekozen verbinding opent Enter de pagina, Escape wist de selectie, plus en min zoomen, Z gaat dichter naar de selectie, nul maakt het wiel weer passend.",
    en: "The wheel shows the constitution in the centre, the national bodies in four branches around it, decentral government and the Kingdom beyond them, and the voters as the rim. The Tweede and Eerste Kamer are drawn as their halls: every seat is a member, with the chair and the government bench. Click a body or a seat to select it: its connections are drawn. Double-click to go closer. Arrow right and left browse the bodies, arrow down and up the seats of the selected chamber, Home and End jump to the first and last. T and Shift+T step through the connections of the selection and Enter follows one. R looks for the route to another body, chosen with the arrows; Escape closes the route. Without a chosen connection Enter opens the page, Escape clears the selection, plus and minus zoom, Z goes closer to the selection, zero fits the wheel again.",
  },
  wheelBench: { nl: "Regeringsbank", en: "Government bench" },
  wheelChair: { nl: "Voorzitter", en: "Chair" },
  canvasCollapse: { nl: "Volledig scherm sluiten", en: "Exit full screen" },
  canvasClose: { nl: "Sluiten", en: "Close" },
  canvasNoScript: {
    nl: "De grafiek en het zoeken hebben JavaScript nodig. Alle feiten staan ook als tekst op de pagina's.",
    en: "The graph and search need JavaScript. Every fact is also on the pages as text.",
  },
  listTitleShort: { nl: "Lijst", en: "List" },
  detailsHintShort: { nl: "Kies een orgaan voor details", en: "Pick a body to see its details" },
  searchCloseShort: { nl: "Sluiten", en: "Close" },
  // Fix wave 05-10-2026: touch mode, the date note, the legend counts.
  exploreLabel: { nl: "Verken", en: "Explore" },
  exploreTitle: {
    nl: "Verken de grafiek: sleep met één vinger. Uit: veeg om de pagina te scrollen.",
    en: "Explore the graph: drag with one finger. Off: swipe to scroll the page.",
  },
  touchHint: {
    nl: "Veeg om de pagina te scrollen. Knijp met twee vingers om te zoomen, of kies Verken om de grafiek met één vinger te slepen.",
    en: "Swipe to scroll the page. Pinch with two fingers to zoom, or choose Explore to drag the graph with one finger.",
  },
  touchHintClose: { nl: "Begrepen", en: "Got it" },
  graphOnlyNote: { nl: "Alleen beschikbaar in de grafiek", en: "Only available in the graph" },
  layerCountNote: { nl: "Aantal organisaties per laag", en: "Organizations per layer" },
  layerCountTitle: { nl: "{n} organisaties", en: "{n} organizations" },
  layerMunicipalitiesTitle: { nl: "{n} organisaties, waarvan {m} gemeenten", en: "{n} organizations, of which {m} municipalities" },
  layerMunicipalitiesNote: { nl: "waarvan {m} gemeenten", en: "of which {m} municipalities" },
  sectorOrganisations: { nl: "{n} organisaties", en: "{n} organizations" },
  // The "as of" date.
  asOfToday: { nl: "Vandaag", en: "Today" },
  asOfButton: { nl: "Datum: {date}", en: "Date: {date}" },
  asOfHeading: { nl: "Datum", en: "Date" },
  asOfCabinets: { nl: "Kabinetten", en: "Cabinets" },
  asOfElections: { nl: "Verkiezingen", en: "Elections" },
  asOfLooking: { nl: "U kijkt terug: {date}", en: "Looking back: {date}" },
  asOfBack: { nl: "Terug naar vandaag", en: "Back to Today" },
  asOfDemissionary: { nl: "demissionair", en: "caretaker" },
  asOfKeyLabel: { nl: "Over deze datum", en: "About this date" },
  asOfKeyHollow: { nl: "Open, vale vorm: geen oprichtingsdatum bekend.", en: "Open, pale shape: no founding date on record." },
  asOfKeyFaint: { nl: "Vage lijn: verbinding zonder datum.", en: "Faint line: a tie without a date." },
  asOfKeySeat: {
    nl: "Lege zetel: kleur van de laatste verkiezing. Niet bekend wie er zat, dus geen vacature.",
    en: "Empty seat: colour of the last election. The member is not on record, so it is not a vacancy.",
  },
  asOfKeyPlaces: { nl: "De zetelplaatsen zijn schematisch.", en: "Seat places are schematic." },
  asOfNobody: { nl: "Voor deze dag zijn geen ambtsdragers vastgelegd.", en: "No office holder is on record for this day." },
  asOfError: { nl: "De gegevens voor deze datum konden niet worden geladen.", en: "The data for this date could not be loaded." },
  asOfUnknownFractie: { nl: "Onbekend", en: "Unknown" },
  hallPhotosShort: { nl: "Foto's", en: "Photos" },
} as const satisfies Record<string, LocString>;

export type DictAreaKey = keyof typeof GRAPH_DICT;

/** Bilingual labels for the eleven top-level branches (Dutch names unchanged). */
export const BRANCH_LABELS_I18N: Record<string, LocString> = {
  regering: { nl: "Regering", en: "Government" },
  "staten-generaal": { nl: "Staten-Generaal", en: "States General" },
  "rechterlijke-macht": { nl: "Rechterlijke macht", en: "Judiciary" },
  "hoge-colleges": { nl: "Hoge colleges van staat", en: "High councils of state" },
  adviescolleges: { nl: "Adviescolleges", en: "Advisory councils" },
  "decentraal-provinciaal": { nl: "Provincies", en: "Provinces" },
  "decentraal-lokaal": { nl: "Gemeenten", en: "Municipalities" },
  waterschap: { nl: "Waterschappen", en: "Water boards" },
  "caribisch-nederland": { nl: "Caribisch Nederland", en: "Caribbean Netherlands" },
  koninkrijk: { nl: "Koninkrijk", en: "Kingdom" },
  zelfstandig: { nl: "Zelfstandige organen", en: "Independent bodies" },
};

/** Bilingual labels for the six organisation types. */
/** The six concentric tiers of the layout, by statutory function. */
export const TIER_LABELS_I18N: Record<string, LocString> = {
  kern: { nl: "Grondwettelijke kern", en: "Constitutional core" },
  politiek: { nl: "Politieke kern", en: "Political core" },
  ministeries: { nl: "Ministeries", en: "Ministries" },
  uitvoering: { nl: "Uitvoering, toezicht en advies", en: "Execution, supervision and advice" },
  decentraal: { nl: "Decentrale overheden", en: "Decentralised authorities" },
  koninkrijk: { nl: "Koninkrijk", en: "Kingdom" },
};

/** Sectors inside the tiers. A sector the table misses falls back to its branch label. */
export const SECTOR_LABELS_I18N: Record<string, LocString> = {
  "hoge-colleges": { nl: "Hoge Colleges van Staat", en: "High Councils of State" },
  "rechterlijke-macht": { nl: "Rechterlijke macht", en: "Judiciary" },
  "staten-generaal": { nl: "Staten-Generaal", en: "States General" },
  regering: { nl: "Regering en kabinet", en: "Government and cabinet" },
  ministeries: { nl: "Ministeries", en: "Ministries" },
  uitvoering: { nl: "Uitvoering", en: "Execution" },
  inspecties: { nl: "Inspecties", en: "Inspectorates" },
  zelfstandig: { nl: "Op afstand (zbo en rwt)", en: "At arm's length (zbo and rwt)" },
  advies: { nl: "Advies en planbureaus", en: "Advisory councils and planning bureaus" },
  provincies: { nl: "Provincies", en: "Provinces" },
  gemeenten: { nl: "Gemeenten", en: "Municipalities" },
  waterschappen: { nl: "Waterschappen", en: "Water boards" },
  caribisch: { nl: "Caribisch Nederland", en: "Caribbean Netherlands" },
  koninkrijk: { nl: "Landen van het Koninkrijk", en: "Countries of the Kingdom" },
};

export const ORG_TYPE_LABELS_I18N: Record<string, LocString> = {
  department: { nl: "Departementen en organen", en: "Departmental bodies" },
  elected: { nl: "Gekozen organen", en: "Elected bodies" },
  commission: { nl: "Commissies", en: "Commissions" },
  advisory: { nl: "Adviesorganen", en: "Advisory bodies" },
  dept_head: { nl: "Hoofdposities", en: "Head positions" },
  constituency: { nl: "Kiesgerechtigden", en: "Electorate" },
};

/** Bilingual labels for every organisation subtype. */
export const ORG_SUBTYPE_LABELS_I18N: Record<string, LocString> = {
  "kiesgerechtigden-nederland": { nl: "Kiesgerechtigden Nederland", en: "Electorate of the Netherlands" },
  "kiezers-caribisch-nederland": { nl: "Kiezers Caribisch Nederland", en: "Caribbean Netherlands electorate" },
  "tweede-kamer": { nl: "Tweede Kamer", en: "House of Representatives" },
  "eerste-kamer": { nl: "Eerste Kamer", en: "Senate" },
  "provinciale-staten": { nl: "Provinciale Staten", en: "Provincial council" },
  gemeenteraad: { nl: "Gemeenteraad", en: "Municipal council" },
  "algemeen-bestuur-waterschap": { nl: "Algemeen bestuur waterschap", en: "Water board assembly" },
  eilandsraad: { nl: "Eilandsraad", en: "Island council" },
  "europees-parlement": { nl: "Europees Parlement", en: "European Parliament" },
  ministerie: { nl: "Ministerie", en: "Ministry" },
  agentschap: { nl: "Agentschap", en: "Agency" },
  uitvoeringsorganisatie: { nl: "Uitvoeringsorganisatie", en: "Executive organization" },
  inspectie: { nl: "Inspectie", en: "Inspectorate" },
  zbo: { nl: "Zelfstandig bestuursorgaan", en: "Independent administrative body" },
  rwt: { nl: "Rechtspersoon met wettelijke taak", en: "Legal entity with statutory task" },
  toezichthouder: { nl: "Toezichthouder", en: "Regulator" },
  "rechterlijke-instantie": { nl: "Rechterlijke instantie", en: "Judicial body" },
  "hoge-college": { nl: "Hoge college van staat", en: "High council of state" },
  adviescollege: { nl: "Adviescollege", en: "Advisory council" },
  planbureau: { nl: "Planbureau", en: "Planning bureau" },
  kiesraad: { nl: "Kiesraad", en: "Electoral council" },
  provincie: { nl: "Provincie", en: "Province" },
  gemeente: { nl: "Gemeente", en: "Municipality" },
  waterschap: { nl: "Waterschap", en: "Water board" },
  "openbaar-lichaam-bes": { nl: "Openbaar lichaam BES", en: "Public body BES" },
  samenwerkingsverband: { nl: "Samenwerkingsverband", en: "Joint arrangement" },
  veiligheidsregio: { nl: "Veiligheidsregio", en: "Safety region" },
  defensieonderdeel: { nl: "Defensieonderdeel", en: "Defence unit" },
  koninkrijksorgaan: { nl: "Koninkrijksorgaan", en: "Kingdom body" },
  "land-regering": { nl: "Regering", en: "Government" },
  "staten-land": { nl: "Staten van het land", en: "Parliament of the country" },
  staatscommissie: { nl: "Staatscommissie", en: "State commission" },
  commissie: { nl: "Commissie", en: "Committee" },
  "raad-van-advies": { nl: "Raad van advies", en: "Advisory council" },
};

/** Bilingual verbs for the edge types shown in the neighbour fan-out and list. */
export const EDGE_TYPE_LABELS_I18N: Record<string, LocString> = {
  advises: { nl: "adviseert", en: "advises" },
  elects: { nl: "kiest", en: "elects" },
  consists_of: { nl: "bestaat uit", en: "consists of" },
  oversees: { nl: "houdt toezicht op", en: "oversees" },
  part_of: { nl: "maakt deel uit van", en: "is part of" },
  appoints: { nl: "benoemt", en: "appoints" },
  office: { nl: "geeft leiding aan", en: "leads" },
  dept_head: { nl: "heeft als departementshoofd", en: "is headed by" },
  confirms: { nl: "bevestigt", en: "confirms" },
  ex_officio: { nl: "zit van rechtswege in", en: "sits in ex officio" },
  administers: { nl: "beheert", en: "administers" },
  subsidises: { nl: "subsidieert", en: "subsidises" },
  accountable_to: { nl: "is verantwoording verschuldigd aan", en: "is accountable to" },
  succeeded_by: { nl: "wordt opgevolgd door", en: "is succeeded by" },
  joint_arrangement_member: { nl: "doet mee in", en: "takes part in" },
};

/** The verb of a tie in a sentence, between the two names. */
export const WHEEL_TIE_VERBS_I18N: Record<WheelLinkType, LocString> = {
  elects: { nl: "kiest", en: "elects" },
  oversees: { nl: "houdt toezicht op", en: "oversees" },
  accountable_to: { nl: "legt verantwoording af aan", en: "is accountable to" },
  advises: { nl: "adviseert", en: "advises" },
  appoints: { nl: "benoemt", en: "appoints" },
  confirms: { nl: "bevestigt", en: "confirms" },
  part_of: { nl: "maakt deel uit van", en: "is part of" },
  joint_arrangement_member: { nl: "doet mee in", en: "takes part in" },
  member_of: { nl: "zit in", en: "sits on" },
  holds_post: { nl: "bekleedt een functie bij", en: "holds a post at" },
};

/** The same for a name that is a plural: the voters, Provinciale Staten. */
export const WHEEL_TIE_VERBS_MANY_I18N: Record<WheelLinkType, LocString> = {
  elects: { nl: "kiezen", en: "elect" },
  oversees: { nl: "houden toezicht op", en: "oversee" },
  accountable_to: { nl: "leggen verantwoording af aan", en: "are accountable to" },
  advises: { nl: "adviseren", en: "advise" },
  appoints: { nl: "benoemen", en: "appoint" },
  confirms: { nl: "bevestigen", en: "confirm" },
  part_of: { nl: "maken deel uit van", en: "are part of" },
  joint_arrangement_member: { nl: "doen mee in", en: "take part in" },
  member_of: { nl: "zitten in", en: "sit on" },
  holds_post: { nl: "bekleden een functie bij", en: "hold a post at" },
};

/** The kinds of tie as the picked body sees them, each way. */
export const WHEEL_KIND_LABELS_I18N: Record<string, LocString> = {
  "elects:out": { nl: "Kiest", en: "Elects" },
  "elects:in": { nl: "Gekozen door", en: "Elected by" },
  "oversees:out": { nl: "Houdt toezicht op", en: "Oversees" },
  "oversees:in": { nl: "Onder toezicht van", en: "Overseen by" },
  "accountable_to:out": { nl: "Legt verantwoording af aan", en: "Accountable to" },
  "accountable_to:in": { nl: "Krijgt verantwoording van", en: "Receives account from" },
  "advises:out": { nl: "Adviseert", en: "Advises" },
  "advises:in": { nl: "Krijgt advies van", en: "Advised by" },
  "appoints:out": { nl: "Benoemt", en: "Appoints" },
  "appoints:in": { nl: "Benoemd door", en: "Appointed by" },
  "confirms:out": { nl: "Bevestigt", en: "Confirms" },
  "confirms:in": { nl: "Bevestigd door", en: "Confirmed by" },
  "part_of:out": { nl: "Deel van", en: "Part of" },
  "part_of:in": { nl: "Bestaat uit", en: "Consists of" },
  "joint_arrangement_member:out": { nl: "Doet mee in", en: "Takes part in" },
  "joint_arrangement_member:in": { nl: "Deelnemers", en: "Participants" },
  "member_of:out": { nl: "Zit in", en: "Sits on" },
  "member_of:in": { nl: "Leden", en: "Members" },
  "holds_post:out": { nl: "Functie bij", en: "Holds a post at" },
  "holds_post:in": { nl: "Functionarissen", en: "Office holders" },
};

/** Bilingual labels for the ties the wheel draws (lib/wheel.ts WheelLinkType), for the legend's key. */
export const WHEEL_LINK_LABELS_I18N: Record<string, LocString> = {
  elects: { nl: "kiest", en: "elects" },
  oversees: { nl: "houdt toezicht op", en: "oversees" },
  accountable_to: { nl: "legt verantwoording af aan", en: "is accountable to" },
  advises: { nl: "adviseert", en: "advises" },
  appoints: { nl: "benoemt", en: "appoints" },
  confirms: { nl: "bevestigt", en: "confirms" },
  part_of: { nl: "maakt deel uit van", en: "is part of" },
  joint_arrangement_member: { nl: "doet mee in", en: "takes part in" },
  member_of: { nl: "zit in (commissie)", en: "sits on (committee)" },
  holds_post: { nl: "bekleedt een functie bij", en: "holds a post at" },
};
