// Plane Spotter's words in five languages. The bar's fonts have no accents: plain ASCII only.

export const LANGS = ["en", "fr", "es", "de", "it"] as const;
export type Lang = (typeof LANGS)[number];

const T: Record<string, [string, string, string, string, string]> = {
  plane: ["plane", "avion", "avion", "Flieger", "aereo"],
  planes: ["planes", "avions", "aviones", "Flieger", "aerei"],
  no_planes: ["No planes", "Aucun avion", "Sin aviones", "Kein Flugzeug", "Nessun aereo"],
  within: ["within", "a moins de", "a menos de", "im Umkreis", "entro"],
  searching: ["Searching...", "Recherche...", "Buscando...", "Suche...", "Ricerca..."],
  offline: ["Offline", "Hors ligne", "Sin conexion", "Offline", "Offline"],
  busy: ["Server busy", "Serveur occupe", "Servidor ocupado", "Server belegt", "Server occupato"],
  error: ["Server error", "Erreur serveur", "Error del servidor", "Serverfehler", "Errore server"],
  retry: ["retry", "nouvel essai", "reintento", "erneut", "riprovo"],
  since: ["since", "depuis", "desde", "seit", "da"],
  updated: ["Updated", "Mis a jour", "Actualizado", "Aktualisiert", "Aggiornato"],
  today: ["Today", "Aujourd'hui", "Hoy", "Heute", "Oggi"],
  seen: ["Planes seen", "Avions vus", "Aviones vistos", "Flugzeuge", "Aerei visti"],
  biggest: ["Biggest", "Le plus gros", "El mas grande", "Der groesste", "Il piu grande"],
  closest: ["Closest pass", "Plus pres", "Paso mas cercano", "Am naechsten", "Piu vicino"],
  none_yet: ["none yet", "pas encore", "ninguno todavia", "noch keiner", "nessuno"],
  at: ["at", "a", "a las", "um", "alle"],
  heli: ["Helicopter", "Helico", "Helicoptero", "Hubschrauber", "Elicottero"],
  demo: ["DEMO", "DEMO", "DEMO", "DEMO", "DEMO"],
  hint_radar: ["Wheel: plane  OK: today", "Molette: avion  OK: jour", "Rueda: avion  OK: hoy", "Rad: Flugzeug  OK: heute", "Rotella: aereo  OK: oggi"],
  hint_stats: ["OK: radar  START: replay", "OK: radar  START: revoir", "OK: radar  START: repetir", "OK: Radar  START: zeigen", "OK: radar  START: rivedi"],
  hint_start: ["START: show again", "START: revoir", "START: ver otra vez", "START: nochmal", "START: rivedi"],
  radius_cut: ["Busy sky: range", "Ciel charge: rayon", "Mucho trafico: radio", "Viel Verkehr: Radius", "Cielo pieno: raggio"],
};

export function tr(key: string, lang: Lang): string {
  const row = T[key];
  if (!row) return key;
  return row[LANGS.indexOf(lang)] || row[0];
}
