# Schnittwerk – Fusion-360-Add-in
# Fügt die Schnitte aus dem Schnittwerk-Schnitt-Generator (ZIP) als Skizzen an der richtigen
# Stelle ein. Menü: Konstruktion → Einfügen → „Schnittwerk-Schnitte“.
import adsk.core, adsk.fusion, traceback
import os, json, zipfile, tempfile, importlib.util

CMD_ID = 'schnittwerkSchnitteEinfuegen'
PANEL_ID = 'InsertPanel'
handlers = []
app = None
ui = None


def fehler(msg):
    if ui:
        ui.messageBox(msg, 'Schnittwerk')


def schnitte_einfuegen():
    dlg = ui.createFileDialog()
    dlg.title = 'Schnittwerk-Schnitte wählen'
    dlg.filter = 'Schnittwerk-ZIP (*.zip);;Schnittbeschreibung (schnitte.json);;Alle Dateien (*.*)'
    dlg.isMultiSelectEnabled = False
    if dlg.showOpen() != adsk.core.DialogResults.DialogOK:
        return
    pfad = dlg.filename
    if pfad.lower().endswith('.zip'):
        ziel = tempfile.mkdtemp(prefix='schnittwerk_')
        with zipfile.ZipFile(pfad) as z:
            z.extractall(ziel)
        ordner = ziel
    else:
        ordner = os.path.dirname(pfad)
    skript = os.path.join(ordner, 'schnitte_fusion.py')
    beschreibung = os.path.join(ordner, 'schnitte.json')
    if not os.path.exists(skript):
        fehler('In der Auswahl fehlt „schnitte_fusion.py“.\nBitte das ZIP aus dem Schnitt-Generator verwenden.')
        return
    if not app.activeProduct or not isinstance(app.activeProduct, adsk.fusion.Design):
        fehler('Bitte zuerst ein Konstruktions-Dokument öffnen.')
        return
    anzahl = '?'
    if os.path.exists(beschreibung):
        try:
            with open(beschreibung, encoding='utf-8') as f:
                anzahl = len(json.load(f).get('schnitte', []))
        except Exception:
            pass
    spec = importlib.util.spec_from_file_location('schnittwerk_schnitte', skript)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod.run({})
    ui.messageBox('{} Schnitt(e) als Skizzen eingefügt.'.format(anzahl), 'Schnittwerk')


class AusfuehrenHandler(adsk.core.CommandEventHandler):
    def notify(self, args):
        try:
            schnitte_einfuegen()
        except Exception:
            fehler('Fehler:\n{}'.format(traceback.format_exc()))


class ErstellenHandler(adsk.core.CommandCreatedEventHandler):
    def notify(self, args):
        try:
            h = AusfuehrenHandler()
            args.command.execute.add(h)
            handlers.append(h)
        except Exception:
            fehler('Fehler:\n{}'.format(traceback.format_exc()))


def run(context):
    global app, ui
    try:
        app = adsk.core.Application.get()
        ui = app.userInterface
        cmd = ui.commandDefinitions.itemById(CMD_ID)
        if not cmd:
            cmd = ui.commandDefinitions.addButtonDefinition(
                CMD_ID, 'Schnittwerk-Schnitte', 'DXF-Schnitte aus Schnittwerk als Skizzen an der richtigen Stelle einfügen')
        h = ErstellenHandler()
        cmd.commandCreated.add(h)
        handlers.append(h)
        panel = ui.allToolbarPanels.itemById(PANEL_ID)
        if panel and not panel.controls.itemById(CMD_ID):
            panel.controls.addCommand(cmd)
    except Exception:
        fehler('Schnittwerk konnte nicht starten:\n{}'.format(traceback.format_exc()))


def stop(context):
    try:
        panel = ui.allToolbarPanels.itemById(PANEL_ID)
        if panel:
            c = panel.controls.itemById(CMD_ID)
            if c:
                c.deleteMe()
        cmd = ui.commandDefinitions.itemById(CMD_ID)
        if cmd:
            cmd.deleteMe()
    except Exception:
        pass
