/** So viele Stücke möchte ich lernen */
export const ZIEL = 50

/** Alle Startwerte und Grenzen fürs Zuhören an einer Stelle. Zeiten in Millisekunden. */
export const WERTE_HOEREN = {
  /** So eng müssen die Töne eines Akkords beieinander liegen */
  akkordfenster: 150,
  /** Nach so vielen falschen Versuchen hilft die App */
  hilfeNach: 3,
  /** So schnell folgen die Töne einer Verzierung höchstens aufeinander, danach ist es die nächste Note */
  zierAbstand: 250,
  /** Rhythmus: erlaubte Abweichung */
  toleranz: 200,
  /** Bei langen Noten ohne Metronom entsprechend mehr, als Anteil ihrer Dauer */
  toleranzAnteil: 0.2,
  /** Liege ich mit dem Metronom gleichmäßig davor oder dahinter, zählt das bis hierher nicht */
  versatz: 200,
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
  /** Beim Durchspielen brauche ich länger, um mich zu orientieren */
  orientieren: 4000,
  /** So weit darf das Tempo unterwegs vom Anfang abweichen, und der Anfang vom Vorzähler */
  tempoHalten: 0.12,
}

/** Alle Zahlen der Übemethode und des Tagesplans. Zeiten in Sekunden, wenn nichts anderes dasteht. */
export const WERTE_UEBEN = {
  abschnittTakte: 4,
  /** So oft hintereinander richtig */
  serie: { B: 1, C: 2, D: 2, F: 1, G: 1, H: 1, verbinden: 1, uebergang: 1, stelle: 2 },
  /** Ging in einem Schritt etwas daneben, muss er so oft hintereinander klappen */
  nachFehler: 2,
  /** Klappt ein Takt mit Metronom so oft nicht, wird er langsamer, höchstens bis zum Tempo von F */
  langsamerNach: 2,
  /** So viele missglückte Durchgänge insgesamt, dann geht es von B zu C */
  misslungenB: 2,
  /** So viele Versuche insgesamt, dann geht es bei F bis H einen Schritt zurück */
  versucheTempo: 3,
  tempo: { F: 0.6, G: 0.8, H: 1, I: 0.8, verbinden: 0.8, mitspielen: 0.6, fehlertakt: 0.8 },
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
  /** So oft wird das ganze Stück an einem Tag höchstens gespielt, dann geht es mit dem nächsten Stück weiter */
  ganzAmTag: 3,
  ausdruckAmTag: 2,
}
export const WERTE_TAG = {
  pflicht: 900,
  /** 5 Minuten Aufwärmen, die übrigen 10 gehören dem, woran ich gerade bin */
  aufwaermen: 300, repertoire: 120, amStueck: 180,
  /** So lange wird an den folgenden Tagen geprüft, was ich zuletzt erarbeitet habe */
  testen: 240,
  /** Ein zweites Repertoirestück gibt es nur, wenn so viele fällig sind, dass sie sich sonst stauen */
  repertoireStau: 4,
  repertoireHoechstens: 240,
  repertoireStuecke: 2,
  /** Längere Stücke kommen im Repertoire in Ausschnitten */
  ausschnitt: 120,
  /** Nach der Pflichtzeit höchstens so lange am selben Abschnitt */
  freiAmAbschnitt: 600,
  abstaende: [3, 7, 14, 30, 60, 120],
  repertoireQuote: 0.9,
  /** War die Pause länger und ist ein neuer Tag, beginnt auch ein neuer Übetag */
  neuerTagNach: 3600,
  /** So oft wird ein abgebrochenes Repertoirestück am selben Tag noch einmal angeboten */
  abgebrochen: 2,
  /** Ohne einen Ton hält die Zeit an */
  pauseNach: 60,
  /** Millisekunden zwischen zwei Durchgängen */
  luecke: 1200,
  /** So lange steht die Zwischenseite, wenn etwas anderes drankommt */
  zwischenseite: 2800,
  /** Millisekunden, die Fehler nach dem Tempotraining zu sehen sind */
  fehlerZeigen: 3500,
}

/** Ausdruck. Anschlagstärken gehen bei MIDI von 1 bis 127, Zeiten in Millisekunden. */
export const WERTE_AUSDRUCK = {
  /** Melodie pro Takt im Mittel mindestens so viel lauter */
  balance: 10,
  /** Kein Ton weiter neben dem Mittel seiner Nachbarn, ab so vielen gleichen kurzen Tönen hintereinander */
  gleichmaessig: 20,
  /** Außerhalb von Läufen, also bei langen Noten und Akkorden, großzügiger */
  einzelton: 30,
  laufAb: 4,
  /** So viel leiser als der Höhepunkt ist der letzte Ton der Phrase */
  phrase: 5,
  /** Lücke zwischen gebundenen Tönen. Einzelne Ausrutscher bis zu diesem Anteil stören nicht. */
  legatoLuecke: 50,
  legatoAnteil: 0.25,
  /** Gehaltene Zeit eines Staccato-Tons als Anteil der notierten Dauer */
  staccato: 0.5,
  /** Forte über Piano, aber nie mehr als dieser Anteil meines eigenen Bereichs */
  lautUeberLeise: 20,
  anteilMeinesBereichs: 0.6,
  /** Letztes gegen erstes Viertel der Stelle */
  crescendo: 10,
  pedal: 350,
  /** Nebentöne einer Verzierung: so weit vor dem Ton, danach, und Vorschläge höchstens so viel zu spät */
  zierVorher: 700, zierNachher: 900, zierGleichzeitig: 60,
  /** So viel von einer Stelle muss richtig gespielt sein, damit sie zählt */
  genugGehoert: 0.7,
  /** Übungsstellen sind höchstens so lang */
  hoechstensTakte: 4,
  /** So oft hintereinander gut, dann sitzt die Stelle */
  serie: 2,
  /** Nach so vielen Versuchen ohne Erfolg spielt die App die Stelle noch einmal vor, nach so vielen lässt sie es für heute */
  wiederVorspielen: 3,
  versuche: 8,
  /** Stille am Ende einer Übungsstelle, und so lange bleibt das Ergebnis stehen */
  stille: 1300,
  zeigen: 4500,
  zeigenGut: 1800,
}
/** Wie kräftig die App selbst spielt. Eher leise, damit es im Kopfhörer angenehm bleibt. */
export const WERTE_VORSPIEL = {
  ohneAngabe: 30,
  stufen: [22, 25, 29, 33, 39, 52, 60, 68], // ppp bis fff
  melodie: 6, begleitung: -10,
  /** Zusatz am Höhepunkt und am letzten Ton eines Bogens */
  hoehepunkt: 3, phrasenende: -5,
  crescendo: 14,
  /** Länge eines Nebentons in Verzierungen, in Millisekunden */
  zierton: 110,
}
/** Kalibrieren: so viele Töne je Lautstärke, und so weit müssen leise, mittel und laut mindestens auseinanderliegen */
export const WERTE_KALIBRIEREN = { toene: 5, abstand: 6 }
