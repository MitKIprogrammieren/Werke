// Sternwerk – Bauanleitung und Plätze der Teile in der Explosionszeichnung.
// Jeder Schritt nennt, was neu dazukommt; gezeigt wird die Baugruppe, an der gerade gearbeitet wird:
// sicht 'u' = Kern bzw. untere Hälfte, 'o' = Deckel bzw. obere Hälfte, 'alles' = beides zusammen.
// neu: ['id'] oder ['id:u'] / ['id:o'] nur für die Teile an der unteren bzw. oberen Baugruppe.
(function (root) {
  'use strict';
  var ISO = 'Jede Ader einzeln mit Kleber-Schrumpfschlauch schließen. Blanke Stellen dürfen sich nie berühren.';
  var FACH = 'Vor dem Dauerbetrieb Verdrahtung und Aufhängung von jemand Fachkundigem ansehen lassen.';
  var WARM = 'Zwei Stunden auf hellster Stufe laufen lassen und anfassen. Handwarm ist gut, heiß oder weich heißt sofort ausstecken.';
  function wled(n) { return { t: 'WLED auf den ESP spielen', x: ['Board an den Computer stecken und install.wled.me öffnen.', 'Einstellen: ' + n + ' LEDs, Typ WS281x, Datenpin GPIO2 (D4), Strombegrenzung 500 mA.', 'Die Grenze nie erhöhen und nach jedem Zurücksetzen neu einstellen, sonst wird der Kern zu warm.'], sicht: 'u', neu: ['esp'], allein: true }; }
  function kette(n) { return { t: 'Lichterkette auf ' + n + ' Pixel kürzen', x: ['Am Eingang beginnen (Pfeil oder „DI“) und ' + n + ' Pixel abzählen. Nur ohne Strom schneiden.', 'Dahinter die drei Adern versetzt abschneiden. Auch am Kettenanfang freie Adern isolieren.', ISO], sicht: 'u', neu: [], zeig: ['pixel:u'], allein: true }; }
  var LOETEN = ['Rote Ader der Buchse: 2 bis 3 cm hinter der Buchse die Sicherung, dahinter an 5V und an Plus der Kette.', 'Schwarze Ader an G und an Minus der Kette. Datenader der Kette an D4.', 'Von der Sicherung nur die Beine isolieren. Sie wird beim Auslösen heiß: Körper frei lassen, mit Abstand zu Kunststoff und Kabeln.', 'Die Farben der Kette prüfen, sie sind nicht immer gleich.', ISO];

  var SCHRITTE = {
    zwoelf: [
      { t: 'Erst zur Probe drucken', x: ['Eine Zacke und die obere Kernhälfte drucken. Kern in PETG, PLA wird in der Wärme weich.', 'Ein Pixel muss stramm im Loch sitzen, ein Magnet stramm in seinem Fach.', 'Passt etwas nicht, unter „Modell“ LED-Loch oder Magnetspiel ändern.'], sicht: 'u', neu: [], zeig: ['oben', 'zacke#0'], blick: 'seite' },
      { t: 'Magnete in die untere Hälfte drücken', x: ['In jede Fläche von innen 5 Magnete, also 30 je Kernhälfte.', 'Alle Magnete auf einer Seite markieren. Die markierte Seite kommt zuerst ins Fach und zeigt nach außen.', 'Je ein Tropfen Sekundenkleber, damit keiner herausfällt und auf den ESP gelangt.', 'Magnete von Kindern fernhalten, verschluckt sind sie gefährlich.'], sicht: 'u', neu: ['unten', 'magnetKern:u'], still: ['unten'] },
      wled(12), kette(12),
      { t: 'Sechs Pixel unten einsetzen', x: ['Pixel 1 von innen in die Bodenfläche drücken, bis der Bund anliegt.', 'Pixel 2 bis 6 reihum in die fünf Flächen daneben.'], sicht: 'u', neu: ['pixel:u'] },
      { t: 'USB-C-Buchse einstecken', x: ['Die zwei Adern zuerst nach innen führen.', 'Buchse von außen in den halben Ausschnitt setzen. Fest sitzt sie erst, wenn der Kern zu ist.'], sicht: 'u', neu: ['usb'], blick: 'schraeg' },
      { t: 'ESP auf den Träger legen und verlöten', x: ['Board in den Rahmen legen und mit einem Kabelbinder sichern. Nach dem Löten breiten Schrumpfschlauch oder Isolierband darüber.'].concat(LOETEN, ['Die zwei Arme des Trägers in die Taschen am Rand legen.']), sicht: 'u', neu: ['traeger', 'esp'], plan: 'usb' },
      { t: 'Obere Hälfte: Magnete und sechs Pixel', x: ['Magnete wie unten: markierte Seite nach außen, je ein Tropfen Kleber.', 'Die Hälfte offen danebenlegen. Pixel 7 bis 11 in die Seitenflächen, Pixel 12 in die Deckfläche.'], sicht: 'o', neu: ['oben', 'magnetKern:o', 'pixel:o'], still: ['oben'] },
      { t: 'Licht testen', x: ['Netzteil 5 V, 1 A anstecken. Alle 12 Pixel müssen leuchten, bevor der Kern zugeht.', 'Stimmen die Farben nicht, in WLED die Farbreihenfolge ändern.', 'Wird etwas heiß oder riecht es, sofort ausstecken. Danach wieder ausstecken.'], sicht: 'u', neu: [], licht: true },
      { t: 'Schnur einfädeln', x: ['Neben der Buchse ist auf jeder Seite ein kleines Loch.', 'Je ein Schnurende von außen durchstecken und innen dick verknoten. Kräftig ziehen, der Knoten darf nicht durchrutschen.'], sicht: 'u', neu: [], blick: 'schraeg' },
      { t: 'Kern schließen und verschrauben', x: ['Kabel nach innen legen, nichts einklemmen. Die fünf Laschen greifen in die obere Hälfte.', 'Fünf Schrauben handfest eindrehen, sie schneiden ihr Gewinde selbst.'], sicht: 'alles', neu: ['oben', 'magnetKern:o', 'pixel:o', 'schraube'] },
      { t: 'Magnete in die Zacken schieben', x: ['5 Magnete je Zacke von der Seite in den Ring schieben, bis sie hinter den Nasen einrasten.', 'Die markierte Seite zeigt hier zur Spitze, sonst stößt sich die Zacke ab.', 'Zum Herausnehmen mit einer Nadel von der Mitte her durch das kleine Loch drücken.'], sicht: 'u', neu: ['magnetZacke#0'], zeig: ['zacke#0'], allein: true, blick: 'unten' },
      { t: 'Zwölf Zacken aufsetzen', x: ['Die zwei Zacken mit Kerbe kommen links und rechts neben die Buchse, Kerbe zur Buchse.', 'Jede Zacke gerade aufsetzen, die Magnete ziehen sie an.', 'Stößt sich eine ab, sind ihre Magnete falsch herum.'], sicht: 'alles', neu: ['zackeKabel', 'zacke', 'magnetZacke'] },
      { t: 'Aufhängen und testen', x: ['Der Stern hängt an der Schnur, nie am Kabel. Haken für mindestens 5 kg, fest verschraubt.', 'Über Kopfhöhe, nicht über einem Bett und außer Reichweite von Kindern. Nur drinnen.', WARM, FACH], sicht: 'alles', neu: [], blick: 'seite' }
    ],
    zwanzig: [
      { t: 'Erst zur Probe drucken', x: ['Deckel und eine Zacke drucken. Kern und Deckel in PETG, PLA wird in der Wärme weich.', 'Die Buchse muss im Hals einschnappen, die Zacke leicht einrasten, ein Pixel stramm im Loch sitzen.', 'Passt etwas nicht, unter „Modell“ das Maß ändern.'], sicht: 'u', neu: [], zeig: ['deckel', 'zackeHals#0'], blick: 'seite' },
      wled(20), kette(20),
      { t: 'USB-C-Buchse in den Hals drücken', x: ['Die beiden Adern durch den Ausschnitt nach innen fädeln.', 'Buchse von oben eindrücken, bis sie einschnappt.'], sicht: 'o', neu: ['deckel', 'usb'], still: ['deckel'], blick: 'seite' },
      { t: 'Schnur in den Hals knoten', x: ['Von oben durch das kleine Loch neben der Buchse fädeln.', 'Innen einen dicken Doppelknoten machen. Kräftig ziehen, er darf nicht durchrutschen.'], sicht: 'o', neu: [], blick: 'seite' },
      { t: 'ESP in die Schale legen und verlöten', x: ['Board in die Schale legen, Kabelbinder durch die Kerben. Nach dem Löten breiten Schrumpfschlauch oder Isolierband darüber.'].concat(LOETEN), sicht: 'u', neu: ['schale', 'esp'], still: ['schale'], allein: true, plan: 'usb' },
      { t: 'Kette vor dem Einbau testen', x: ['Netzteil 5 V, 1 A anstecken. Alle 20 Pixel müssen leuchten.', 'Stimmen die Farben nicht, in WLED die Farbreihenfolge ändern. Danach ausstecken.'], sicht: 'u', neu: [], zeig: ['pixel:u'], allein: true, licht: true },
      { t: '15 Pixel in den Kern drücken', x: ['Mit dem letzten Pixel der Kette unten beginnen, dann im Zickzack rund um den Kern.', 'Von innen drücken, bis der Bund anliegt. Sitzt eines locker, ein Tropfen Heißkleber von innen.', 'Übriges Kabel in Schlaufen an die Wand legen, die Mitte bleibt frei.'], sicht: 'u', neu: ['kern', 'pixel:u'], still: ['kern'] },
      { t: 'ESP in die Mitte legen', x: ['Die Schale liegt lose zwischen den Pixeln auf den Adern.', 'Sie deckt die Lötseite ab. Vorher prüfen, dass nichts blank ist.'], sicht: 'u', neu: ['schale', 'esp'] },
      { t: 'Fünf Pixel in den Deckel drücken', x: ['Der Deckel liegt offen neben dem Kern. Die ersten fünf Pixel von innen eindrücken.'], sicht: 'o', neu: ['pixel:o'] },
      { t: 'Deckel aufsetzen und verschrauben', x: ['Vorher noch einmal testen, dann ausstecken.', 'Adern nach innen legen, nichts einklemmen. Ecken bündig ausrichten.', 'Fünf Schrauben M3 × 12 handfest eindrehen, sie schneiden ihr Gewinde selbst.'], sicht: 'alles', neu: ['deckel', 'usb', 'pixel:o', 'schraube'] },
      { t: '15 Zacken aufstecken', x: ['Jede gerade über ihren Kragen drücken, bis sie einrastet.', 'Unten beginnen und den Stern dabei weiterdrehen.'], sicht: 'alles', neu: ['zacke'] },
      { t: 'Die fünf oberen Zacken aufstecken', x: ['Das sind die mit dem großen Ausschnitt. Er zeigt zum Hals mit der Buchse.', 'Sie verdecken die Schrauben. Zum Öffnen zuerst diese fünf abziehen.'], sicht: 'alles', neu: ['zackeHals'] },
      { t: 'Aufhängen und testen', x: ['Der Stern hängt an der Schnur, nie am Kabel. Haken für mindestens 5 kg, fest verschraubt.', 'Über Kopfhöhe, nicht über einem Bett und außer Reichweite von Kindern. Nur drinnen.', WARM, FACH], sicht: 'alles', neu: [], blick: 'seite' }
    ],
    rot: [
      { t: 'Erst zur Probe drucken', x: ['Deckel, Tülle, beide Klemmenhälften und je eine Zacke drucken. Kern und Deckel in PETG, sie brauchen Stützen.', 'Kabel messen und unter „LEDs und Passung“ eintragen, sonst hält die Klemme nicht. Höchstens 6,5 mm. Den Mantel nie abschneiden, er trägt den Stern.', 'Kein Netzkabel nehmen, sondern ein UV-beständiges Steuerkabel ohne grün-gelbe Ader.'], sicht: 'u', neu: [], zeig: ['deckel', 'tuelle', 'klemme', 'quadrat#8'], blick: 'seite' },
      { t: 'WLED auf den ESP spielen', x: ['Board an den Computer stecken und install.wled.me öffnen.', 'Einstellen: 25 LEDs, Typ WS281x, Datenpin GPIO2 (D4), Strombegrenzung 500 mA.', 'Die Grenze nie erhöhen und nach jedem Zurücksetzen neu einstellen.', 'Das Board kommt später in die Dose, nicht in den Stern.'], sicht: 'u', neu: [], leer: 'Der ESP sitzt außerhalb in der wasserdichten Dose.' },
      kette(25),
      { t: 'Einbaustecker in den Deckel schrauben', x: ['Von oben einstecken, der Dichtring bleibt außen am Flansch.', 'Die flachen Seiten passen nur in zwei Richtungen. Mutter von innen handfest anziehen.'], sicht: 'o', neu: ['deckel', 'einbau', 'mutter'], still: ['deckel'], blick: 'seite' },
      { t: '17 Pixel in den Kern drücken', x: ['Pixel 1 ganz unten in die Mitte, 2 bis 9 rundherum in die schrägen Flächen, 10 bis 17 in die Seiten.', 'Die in den Seiten schräg einfädeln, der Rand oben steht etwas nach innen.', 'Übriges Kabel flach an die Wand legen, die Mitte bleibt frei.'], sicht: 'u', neu: ['kern', 'pixel:u'], still: ['kern'] },
      { t: 'Acht Pixel in den Deckel, Pixel 1 anlöten', x: ['Pixel 18 bis 25 rundherum in den umgedrehten Deckel drücken.', 'Pixel 1 an den Einbaustecker: Kontakt 1 Plus 5 V, Kontakt 2 Minus, Kontakt 3 Daten. Die Nummern stehen klein am Stecker.', ISO], sicht: 'o', neu: ['pixel:o'], plan: 'sp13' },
      { t: 'Tülle aufs Kabel, Stecker anlöten', x: ['Reihenfolge: zuerst die Tülle mit der Spitze voran, dann Endmutter, Dichtung und Gehäuse des Steckers.', 'Gleiche Nummern wie im Stern. Endmutter fest anziehen, sie dichtet am Kabel.', 'Etikett ans Kabelende: „Nur 5 V – niemals an 230 V“.', ISO], sicht: 'o', neu: ['kabel', 'tuelle', 'stecker'], allein: true, blick: 'seite', plan: 'sp13' },
      { t: 'ESP und Buchse in die Dose einbauen', x: ['Einbaubuchse mit Löchern in die Dose schrauben. Das Loch ist etwa 13 mm groß, vorher am Gewinde messen.', 'Sicherung 2 bis 3 cm hinter der USB-Buchse in die rote Ader, dahinter an 5V. Schwarz an G.', 'An die Einbaubuchse: Kontakt 1 an 5V, Kontakt 2 an G, Kontakt 3 an D4.', 'Ans freie Kabelende den Kabelstecker mit Stiften löten. Gleiche Nummern wie am anderen Ende.', 'Von der Sicherung nur die Beine isolieren, sie wird beim Auslösen heiß.', 'Dose beschriften: „Nur 5 V – niemals an 230 V. Netzteil höchstens 1 A“.'], sicht: 'o', neu: [], plan: 'sp13', blick: 'seite' },
      { t: 'Vor dem ersten Strom durchmessen', x: ['Nichts ist eingesteckt. Multimeter auf Durchgang.', 'Kabel an die Dose stecken, dann von der Dose bis zum Kabelende am Stern: 5V nur an Kontakt 1, G nur an 2, D4 nur an 3. Im Stern genauso.', 'Piept es zwischen 1 und 2, liegt ein Kurzschluss vor. Erst suchen, nicht einstecken.'], sicht: 'o', neu: [], plan: 'sp13', blick: 'seite' },
      { t: 'Testen, dann innen abdichten', x: ['Stecker aufschrauben, Netzteil 5 V, 1 A anstecken, alle Pixel auf Rot. Wird etwas heiß, sofort ausstecken.', 'Leuchtet alles: ausstecken und die Lötstellen am Einbaustecker mit neutralem Silikon oder Epoxidharz bedecken. Ganz aushärten lassen.'], sicht: 'o', neu: [], licht: true, blick: 'seite' },
      { t: 'Deckel aufsetzen und verschrauben', x: ['Kabel nach innen legen, keines einklemmen.', 'Vier Schrauben M3 × 12 handfest anziehen.'], sicht: 'alles', neu: ['deckel', 'einbau', 'mutter', 'pixel:o', 'schraube'], ohne: ['stecker', 'kabel', 'tuelle'] },
      { t: 'Kabelklemme setzen', x: ['Stecker aufschrauben, Tülle probeweise aufsetzen und das Kabel an der Spitze anzeichnen.', 'Beide Hälften ums Kabel, das dünne Ende nach oben, 2 mm unter der Markierung. So bleibt das Kabel zum Stecker locker.', 'Einen Kabelbinder in die Rille, einen direkt darunter ums Kabel. Beide sehr fest ziehen.'], sicht: 'alles', neu: ['stecker', 'kabel', 'klemme', 'binder'], ohne: ['tuelle'], still: ['kabel'], blick: 'seite', nah: ['stecker', 'klemme', 'einbau'] },
      { t: 'Tülle aufsetzen und verschrauben', x: ['Tülle herunterschieben, bis der Rand aufsitzt.', 'Zwei Schrauben M3 × 12 von der Seite handfest anziehen, eine vorn, eine hinten.', 'Am Kabel kräftig ziehen: Es darf nicht rutschen.'], sicht: 'alles', neu: ['tuelle', 'schraubeTuelle'], blick: 'seite' },
      { t: 'Obere und seitliche Zacken aufklipsen', x: ['16 Zacken ohne Loch: 12 viereckige und 4 dreieckige.', 'Am Fuß anfassen und gerade aufdrücken, bis es klickt.'], sicht: 'alles', neu: ['dreieck', 'quadrat'] },
      { t: 'Untere Zacken aufklipsen', x: ['Die 9 mit Ablaufloch, zuletzt die ganz unten. Das Loch zeigt nach unten, damit Wasser abläuft.', 'Stern dabei am Kabel halten lassen, nicht auf die Spitzen stellen. An jeder Zacke kurz ziehen.'], sicht: 'alles', neu: ['dreieckLoch', 'quadratLoch'], blick: 'tief' },
      { t: 'Aufhängen und testen', x: ['Abspannklemme mit mindestens 5 kg Traglast ums Kabel, direkt darüber einen Kabelbinder als Stopp.', 'Vorher ohne Stern dicht über dem Boden mit etwa 5 kg am Kabel ziehen. Nichts darf rutschen.', 'Haken für mindestens 5 kg, über Kopfhöhe, nicht über einem Bett. Dose unter ein Dach, Netzteil immer trocken.', WARM, 'Für den Stern gilt keine IP-Klasse. ' + FACH], sicht: 'alles', neu: [], blick: 'seite' }
    ]
  };

  // Bauanleitung passend zu den Einstellungen: mit beleuchteter Spitze kommen beim 25er zwei 8-mm-LEDs dazu
  function schritte(z) {
    var l = SCHRITTE[z.stern];
    if (z.stern !== 'rot' || !z.krone) return l;
    var neu = [];
    l.forEach(function (s) {
      var k = {}, i; for (i in s) k[i] = s[i];
      if (/^Erst zur Probe/.test(s.t)) k.x = s.x.concat(['Die Tülle aus durchscheinendem PETG drucken, nie aus PLA. Sie trägt den ganzen Stern.']);
      if (/^WLED auf/.test(s.t)) k.x = s.x.map(function (x) { return x.replace('25 LEDs', '27 LEDs'); });
      if (/^Lichterkette/.test(s.t)) k.x = ['Am Eingang beginnen (Pfeil oder „DI“) und 25 Pixel abzählen. Nur ohne Strom schneiden.', 'Erst kurz vor Pixel 26 abschneiden: Die drei Adern hinter Pixel 25 gehen weiter zur Spitze.', 'Freie Adern am Kettenanfang isolieren.', ISO];
      if (/^Testen/.test(s.t)) k.x = [s.x[0], 'Zeigen nur die zwei LEDs der Spitze falsche Farben, in WLED unter „LED Preferences“ einen „Color Order Override“ anlegen: Start 25, Länge 2.', s.x[1], 'Auch rund um die zwei 8-mm-LEDs abdichten: von oben eine Naht Silikon am Rand, von innen über Bund und Beine. Der Leuchtkopf bleibt frei.'];
      if (/^Deckel aufsetzen/.test(s.t)) k.neu = s.neu.concat(['ledSpitze']);
      neu.push(k);
      if (/^Acht Pixel/.test(s.t)) neu.push({ t: 'Zwei LEDs für die Spitze anlöten', x: ['LED Thomsen LED-8-RGB-SK mit den zwei kurzen Beinen nach links halten. Von links: DIN, Plus 5 V, Minus, DOUT. Andere LEDs sind anders belegt, dann gilt deren Datenblatt.', 'Zuerst eine LED einzeln testen.', 'Plus von Pixel 25 an 5V beider LEDs, Minus an Minus beider LEDs.', 'Daten von Pixel 25 an DIN der ersten LED, deren DOUT an DIN der zweiten. Der letzte DOUT bleibt frei und wird isoliert.', 'Die Löcher haben genau 8 mm. Klemmt es nach dem Druck, von Hand mit einem 8-mm-Bohrer nachgehen, nicht drücken.', 'LEDs von innen bis zum Bund ins Loch stecken und mit einem Tropfen Silikon halten. Ganz abgedichtet wird erst nach dem Test.', ISO], sicht: 'o', neu: ['ledSpitze'], blick: 'schraeg', plan: 'spitze' });
    });
    return neu;
  }

  // Schaltplan als Bild: usb = alles im Stern, sp13 = ESP in der Dose, Kabel mit Stecker zum Stern
  function plan(art) {
    if (art === 'spitze') {
      var k = function (x, t, ein) { return '<rect x="' + x + '" y="70" width="88" height="70" rx="9" fill="none" stroke="currentColor" stroke-width="1.6"/><text x="' + (x + 44) + '" y="93" text-anchor="middle">' + t + '</text>' + (ein ? '<text class="k" x="' + (x + 6) + '" y="123">DIN</text>' : '') + '<text class="k" x="' + (x + 82) + '" y="123" text-anchor="end">DOUT</text>'; };
      return '<svg viewBox="0 0 340 208" role="img" aria-label="Schaltplan: Plus und Minus von Pixel 25 an beide LEDs, Daten von Pixel 25 zu LED 1 und weiter zu LED 2">' +
        '<path d="M46 70V34H294V70M170 34V70" fill="none" stroke="#d23b2f" stroke-width="3"/><circle cx="170" cy="34" r="4.5" fill="#d23b2f"/><path d="M46 140V176H294V140M170 176V140" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="170" cy="176" r="4.5" fill="currentColor"/>' +
        '<path d="M90 119H126M214 119H250" fill="none" stroke="#1f9d55" stroke-width="3"/>' + k(2, 'Pixel 25') + k(126, 'LED 1', 1) + k(250, 'LED 2', 1) + '<text class="k" x="2" y="22">Plus 5 V</text><text class="k" x="2" y="198">Minus</text></svg><p class="klein">Rot: Plus 5 V. Grün: Daten. Die dritte Leitung ist Minus.</p>';
    }
    var R = '#d23b2f', S = 'currentColor', G = '#1f9d55', o = '', w = 340, sp = art === 'sp13';
    var kasten = function (x, y, b, h, t, t2) { return '<rect x="' + x + '" y="' + y + '" width="' + b + '" height="' + h + '" rx="9" fill="none" stroke="currentColor" stroke-width="1.6"/><text x="' + (x + b / 2) + '" y="' + (y + h / 2 + (t2 ? -3 : 5)) + '" text-anchor="middle">' + t + '</text>' + (t2 ? '<text class="k" x="' + (x + b / 2) + '" y="' + (y + h / 2 + 13) + '" text-anchor="middle">' + t2 + '</text>' : ''); };
    var linie = function (d, f) { return '<path d="' + d + '" fill="none" stroke="' + f + '" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>'; };
    var punkt = function (x, y, f) { return '<circle cx="' + x + '" cy="' + y + '" r="4.5" fill="' + f + '"/>'; };
    o += kasten(6, 40, 62, 84, 'USB-C') + kasten(196, 92, 82, 62, 'ESP') + kasten(268, 186, 66, 58, sp ? 'Kabel' : 'Kette', sp ? 'SP13' : 'Pixel 1');
    o += linie('M68 60H92', R) + '<rect x="92" y="49" width="76" height="22" rx="11" fill="none" stroke="' + R + '" stroke-width="2"/><text class="k" x="130" y="64" text-anchor="middle">1,1 A</text>' + linie('M168 60H310V186', R) + linie('M214 60V92', R) + punkt(214, 60, R);
    o += linie('M68 108H132V228H268', S) + linie('M132 142H196', S) + punkt(132, 142, S);
    o += linie('M237 154V207H268', G);
    o += '<text class="k" x="220" y="86">5V</text><text class="k" x="176" y="136">G</text><text class="k" x="243" y="170">D4</text><text class="k" x="96" y="42">Sicherung</text>';
    if (sp) o += '<text class="k" x="318" y="180">1</text><text class="k" x="254" y="222" text-anchor="middle">2</text><text class="k" x="254" y="201" text-anchor="middle">3</text>';
    return '<svg viewBox="0 0 ' + w + ' 252" role="img" aria-label="Schaltplan: USB-C-Plus über die Sicherung an 5V des ESP und Plus der Kette, Minus an G und Minus der Kette, Daten von D4 zur Kette">' + o + '</svg><p class="klein">Rot: Plus 5 V. Grün: Daten. Die dritte Leitung ist Minus.' + (sp ? ' 1, 2 und 3 sind die Kontakte an allen vier SP13-Teilen. Alles links davon sitzt in der Dose.' : '') + '</p>';
  }

  // Wohin ein Teil beim Auseinanderziehen wandert. n = Richtung nach außen, oben = gehört zur oberen Baugruppe
  function weg(stern, id, n, oben) {
    var B = oben ? 0.55 : 0, raus = { zacke: 0.85, zackeKabel: 0.85, zackeHals: 0.85, quadrat: 0.85, quadratLoch: 0.85, dreieck: 0.85, dreieckLoch: 0.85, pixel: 0.42, magnetZacke: 0.64, magnetKern: 0.2 }[id];
    if (raus) return [n[0] * raus, n[1] * raus, n[2] * raus + B];
    if (id === 'usb' && stern === 'zwoelf') return [n[0] * 0.62, n[1] * 0.62, 0.27];
    if (id === 'schraube' && stern === 'zwoelf') return [n[0] * 0.3, n[1] * 0.3, n[2] * 0.3 + B];
    if (id === 'schraubeTuelle') return [n[0] * 0.3, n[1] * 0.3, 1.05];
    return [0, 0, { oben: B, deckel: B, schale: 0.2, traeger: 0.2, esp: 0.34, usb: B + 0.3, schraube: B + 0.22, mutter: 0.42, einbau: B + 0.13, stecker: B + 0.24, binder: B + 0.33, ledSpitze: 0.36, klemme: B + 0.36, tuelle: 1.05, kabel: 1.2 }[id] || 0];
  }
  // Woher ein Teil in der Bauanleitung kommt, in mm
  function woher(stern, id, n, oben) {
    if (id === 'pixel' || id === 'magnetKern') return [-n[0] * 34, -n[1] * 34, -n[2] * 34];
    if (id === 'magnetZacke' || /^(zacke|quadrat|dreieck)/.test(id)) return [n[0] * 70, n[1] * 70, n[2] * 70];
    if (id === 'usb' && stern === 'zwoelf') return [n[0] * 45, n[1] * 45, 0];
    if (id === 'schraube' && stern === 'zwoelf') return [n[0] * 60, n[1] * 60, n[2] * 60];
    if (id === 'schraubeTuelle') return [n[0] * 45, n[1] * 45, 0];
    return [0, 0, id === 'mutter' || id === 'ledSpitze' ? -40 : id === 'schraube' ? 110 : 70];
  }
  var api = { SCHRITTE: SCHRITTE, schritte: schritte, plan: plan, weg: weg, woher: woher };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Anleitung = api;
})(typeof window !== 'undefined' ? window : this);
