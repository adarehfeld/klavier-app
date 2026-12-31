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
