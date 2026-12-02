// Airlines and aircraft types, packed in strings to keep the memory small: "|CODE:Name" one after another.

// ICAO airline prefix (the first three letters of the callsign) -> a short name.
const AIRLINES =
  "|AFR:Air France|HOP:Air France|BAW:British Airways|SHT:British Airways|EZY:easyJet|EJU:easyJet|EZS:easyJet" +
  "|RYR:Ryanair|RUK:Ryanair|MAY:Ryanair|DLH:Lufthansa|CLH:Lufthansa|KLM:KLM|KLC:KLM|TVF:Transavia|TRA:Transavia" +
  "|IBE:Iberia|IBS:Iberia|VLG:Vueling|ITY:ITA Airways|SWR:Swiss|EDW:Edelweiss|AUA:Austrian|SAS:SAS|FIN:Finnair" +
  "|TAP:TAP Portugal|BEL:Brussels|AEE:Aegean|THY:Turkish|PGT:Pegasus|WZZ:Wizz Air|WMT:Wizz Air|WUK:Wizz Air" +
  "|NAX:Norwegian|NOZ:Norwegian|NSZ:Norwegian|EWG:Eurowings|CFG:Condor|TOM:TUI|TFL:TUI|JAF:TUI|TUI:TUI" +
  "|VIR:Virgin Atlantic|VOE:Volotea|BTI:airBaltic|LOT:LOT|ICE:Icelandair|AEA:Air Europa|EXS:Jet2|LOG:Loganair" +
  "|SXS:SunExpress|ENT:Enter Air|LGL:Luxair|CTN:Croatia|FBU:French bee|CRL:Corsair|ASL:ASL Airlines|AIB:Airbus" +
  "|UAE:Emirates|QTR:Qatar Airways|ETD:Etihad|SVA:Saudia|ELY:El Al|MSR:EgyptAir|RAM:Royal Air Maroc" +
  "|DAH:Air Algerie|TAR:Tunisair|FDB:flydubai|ABY:Air Arabia|AAL:American|DAL:Delta|UAL:United|ACA:Air Canada" +
  "|ROU:Air Canada|TSC:Air Transat|WJA:WestJet|SWA:Southwest|JBU:JetBlue|ASA:Alaska|NKS:Spirit|FFT:Frontier" +
  "|SKW:SkyWest|RPA:Republic|ENY:Envoy|CPA:Cathay Pacific|SIA:Singapore|JAL:JAL|ANA:ANA|KAL:Korean Air" +
  "|CCA:Air China|CES:China Eastern|CSN:China Southern|QFA:Qantas|ANZ:Air New Zealand|VOZ:Virgin Australia" +
  "|JST:Jetstar|AIC:Air India|ETH:Ethiopian|KQA:Kenya Airways|SAA:South African|LAN:LATAM|TAM:LATAM" +
  "|AVA:Avianca|AMX:Aeromexico|CMP:Copa|FDX:FedEx|UPS:UPS|BCS:DHL|DHK:DHL|DHL:DHL|GEC:Lufthansa Cargo" +
  "|CLX:Cargolux|NJE:NetJets|VJT:VistaJet|CSA:Czech Airlines|ROT:Tarom|AFL:Aeroflot|AXY:Axis|BBC:Biman";

// ICAO type designator -> a readable name.
const TYPES =
  "|A318:A318|A319:A319|A320:A320|A321:A321|A19N:A319neo|A20N:A320neo|A21N:A321neo|A332:A330-200" +
  "|A333:A330-300|A338:A330-800|A339:A330-900|A343:A340-300|A346:A340-600|A359:A350-900|A35K:A350-1000" +
  "|A388:A380|A306:A300|A310:A310|BCS1:A220-100|BCS3:A220-300|A3ST:Beluga|A337:BelugaXL|A400:A400M" +
  "|B712:717|B733:737-300|B734:737-400|B735:737-500|B736:737-600|B737:737-700|B738:737-800|B739:737-900" +
  "|B37M:737 MAX 7|B38M:737 MAX 8|B39M:737 MAX 9|B3XM:737 MAX 10|B744:747-400|B748:747-8|B752:757-200" +
  "|B753:757-300|B762:767-200|B763:767-300|B764:767-400|B772:777-200|B77L:777-200LR|B773:777-300" +
  "|B77W:777-300ER|B779:777-9|B788:787-8|B789:787-9|B78X:787-10|BLCF:Dreamlifter|MD11:MD-11" +
  "|E170:E170|E75L:E175|E75S:E175|E190:E190|E195:E195|E290:E190-E2|E295:E195-E2|CRJ2:CRJ200|CRJ7:CRJ700" +
  "|CRJ9:CRJ900|CRJX:CRJ1000|AT43:ATR 42|AT45:ATR 42|AT46:ATR 42|AT72:ATR 72|AT75:ATR 72|AT76:ATR 72" +
  "|DH8D:Dash 8 Q400|DH8C:Dash 8|SF34:Saab 340|C25A:Citation|C25B:Citation|C56X:Citation|C68A:Citation" +
  "|C510:Citation|PC12:PC-12|PC24:PC-24|C172:Cessna 172|C152:Cessna 152|C182:Cessna 182|P28A:Piper" +
  "|SR22:Cirrus SR22|SF50:Cirrus Jet|DA40:DA40|DA42:DA42|TBM9:TBM 900|TBM7:TBM 700|GLF6:G650|GLF5:G550" +
  "|GLEX:Global|GL7T:Global 7500|FA7X:Falcon 7X|FA8X:Falcon 8X|F900:Falcon 900|F2TH:Falcon 2000" +
  "|C130:C-130|C30J:C-130J|K35R:KC-135|A124:An-124|A225:An-225|EC35:H135|EC45:H145|EC30:H130|EC55:H155" +
  "|AS50:Ecureuil|AS65:Dauphin|A139:AW139|A169:AW169|A109:AW109|R44:R44|R22:R22|H160:H160|EC75:H175";

// Types from the biggest down (for the biggest plane of the day): the first is the biggest.
const BIG = " A225 A124 A388 B748 B744 A3ST A337 BLCF B77W B779 B773 A35K B77L B772 A346 MD11 B78X A359 B789 A343 A339 A333 B764 B788 A338 A332 B763 A306 A400 B762 A310 B753 B752 ";

function look(table: string, code: string): string {
  if (!code) return "";
  const i = table.indexOf(`|${code}:`);
  if (i < 0) return "";
  const from = i + code.length + 2;
  const end = table.indexOf("|", from);
  return table.slice(from, end < 0 ? table.length : end);
}

/** The airline of a callsign ("AFR706" -> "Air France"), or "" when it is not an airline's. */
export function airlineOf(call: string): string {
  if (!/^[A-Z]{3}\d/.test(call)) return "";
  return look(AIRLINES, call.slice(0, 3));
}

/** A readable type ("B38M" -> "737 MAX 8"); the code itself when unknown. */
export function typeName(code: string): string {
  return look(TYPES, code) || code;
}

/** How big a plane is, to find the biggest of the day: higher is bigger, 0 unknown. */
export function sizeScore(code: string, category: string): number {
  const i = code ? BIG.indexOf(` ${code} `) : -1;
  if (i >= 0) return 1000 - i; // the list is 5 characters a type
  const cat: Record<string, number> = { A5: 300, A4: 250, A3: 200, A6: 150, A2: 100, A1: 50, A7: 40 };
  return cat[category] || 0;
}

// Planes worth looking up for: the giants, the odd ones, the military transports.
const RARE = " A388 B748 B744 B742 A3ST A337 BLCF A124 A225 A400 C130 C30J C17 C5M K35R MD11 A306 CONC ";
/** True for a plane worth going to the window for. */
export const isRare = (code: string) => !!code && RARE.indexOf(` ${code} `) >= 0;
