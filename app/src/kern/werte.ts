/** Alle Startwerte und Grenzen fürs Zuhören an einer Stelle. Zeiten in Millisekunden. */
export const WERTE_HOEREN = {
  /** So eng müssen die Töne eines Akkords beieinander liegen */
  akkordfenster: 150,
  /** Nach so vielen falschen Versuchen hilft die App */
  hilfeNach: 3,
  /** Rhythmus: erlaubte Abweichung */
  toleranz: 150,
  /** Töne, die weiter danebenliegen, gehören nicht mehr zu dieser Note */
  suchfenster: 450,
  /** Beim Durchspielen: Pause, ab der es Stocken ist, als Vielfaches der notierten Dauer und mindestens in ms */
  stockenFaktor: 1.7,
  stockenMindestens: 400,
  /** Stille nach dem letzten Ton des Stücks, bis die Auswertung kommt */
  stilleAmEnde: 2500,
  /** Stille mitten im Stück, nach der das Gespielte ausgewertet wird */
  stilleMittendrin: 15000,
  /** Zeit zum Hinlegen der Hände vor dem Vorzähler */
  haendeHinlegen: 3000,
}

/** Alle Zahlen der Übemethode und des Tagesplans. Zeiten in Sekunden, wenn nichts anderes dasteht. */
export const WERTE_UEBEN = {
  abschnittTakte: 4,
  /** So oft hintereinander richtig */
  serie: { B: 3, C: 2, D: 2, F: 2, G: 2, H: 2, verbinden: 2, stelle: 2 },
  /** So viele missglückte Durchgänge insgesamt, dann geht es von B zu C */
  misslungenB: 2,
  /** So viele Versuche insgesamt, dann geht es bei F bis H einen Schritt zurück */
  versucheTempo: 3,
  tempo: { F: 0.6, G: 0.8, H: 1, I: 0.8, verbinden: 0.8, mitspielen: 0.6 },
  /** Höchstens so viele Fehlertakte werden nach dem Durchspielen sofort geübt */
  sofort: 2,
  /** Klappt ein Fehlertakt so oft nicht, kommt er später wieder */
  sofortVersuche: 5,
  /** Ab so vielen fehlerfreien Malen gilt ein Takt als sicher, ein einzelner Ausrutscher löst dann nichts aus */
  sicherAb: 2,
  /** Töne sitzen: an so vielen verschiedenen Tagen perfekt, höchstens so weit neben dem Zieltempo */
  perfektTage: 2,
  tempoAbweichung: 0.05,
  /** Klappt es nach so vielen Übetagen nicht, geht es trotzdem weiter */
  hoechstensTageGanz: 10,
  hoechstensTageAusdruck: 5,
}
export const WERTE_TAG = {
  pflicht: 900,
  lesen: 60, aufwaermen: 120, repertoire: 120, neues: 420, amStueck: 180,
  repertoireHoechstens: 240,
  repertoireStuecke: 2,
  /** Längere Stücke kommen im Repertoire in Ausschnitten */
  ausschnitt: 120,
  /** Nach der Pflichtzeit höchstens so lange am selben Abschnitt */
  freiAmAbschnitt: 600,
  abstaende: [3, 7, 14, 30, 60, 120],
  repertoireQuote: 0.9,
  /** Ohne einen Ton hält die Zeit an */
  pauseNach: 60,
  /** Millisekunden zwischen zwei Durchgängen */
  luecke: 1200,
  /** Millisekunden, die Fehler nach dem Tempotraining zu sehen sind */
  fehlerZeigen: 3500,
}
