#!/usr/bin/env python3
# Port FLX4 -> FLX6 : Pad FX (Unit3/4) + Reverse Roll + Slip Loops + Smart CFX sur MERGE FX
import re, sys, shutil

JS = 'res/controllers/Pioneer-DDJ-FLX6-script.js'
XML = 'res/controllers/Pioneer-DDJ-FLX6.midi.xml'

shutil.copy(JS, JS + '.bak')
shutil.copy(XML, XML + '.bak')
ok = True

def check(label, cond):
    global ok
    print(('OK  ' if cond else 'FAIL') + ' ' + label)
    if not cond:
        ok = False

# ================= JS =================
js = open(JS).read()

# 1) Hook init
anchor = 'engine.setValue("[Skin]", "active_fx_unit", 1);'
check('js: init anchor', js.count(anchor) == 1)
js = js.replace(anchor, anchor + '\n\n    PioneerDDJFLX6.padFxInit();')

# 2) stopMergeFx: re-appliquer Smart CFX au release des pads QuickFX (decks 3/4)
anchor2 = 'this.mergeFxEnabled[group] = false;'
check('js: stopMergeFx anchor', js.count(anchor2) == 1)
js = js.replace(anchor2, anchor2 + '''
    // NOTE(pi-fork): re-apply Smart CFX effect after chain preset restore
    if (PioneerDDJFLX6.smartCfxActive) {
        const fx = PioneerDDJFLX6.kSmartCfxEffects[PioneerDDJFLX6.smartCfxSelectedIndex];
        PioneerDDJFLX6.smartCfxLoadEffect(fx.index);
    }''')

# 3) Bloc Pad FX + Smart CFX (porte de la FLX4)
js += '''

// ============================================================
// PAD FX (port FLX4 : 8 slots = Unit3 (Deck1) + Unit4 (Deck2))
// Unit3 = master edite a la souris ; Unit4 le mirroir (effet +
// meta + params). Enable independant par deck (hold).
// ============================================================
PioneerDDJFLX6.padFxSyncSlot = function(slotNumber) {
    const src = "[EffectRack1_EffectUnit3_Effect" + slotNumber + "]";
    const dst = "[EffectRack1_EffectUnit4_Effect" + slotNumber + "]";

    engine.makeConnection(src, "loaded_effect", function(value) {
        engine.setValue(dst, "loaded_effect", value);
        PioneerDDJFLX6.padFxUpdateLed(slotNumber, value !== 0);
    });
    PioneerDDJFLX6.padFxUpdateLed(slotNumber, engine.getValue(src, "loaded_effect") !== 0);
    engine.makeConnection(src, "meta", function(value) {
        engine.setValue(dst, "meta", value);
    });
    for (let p = 1; p <= 3; p++) {
        engine.makeConnection(src, "parameter" + p, function(value) {
            engine.setValue(dst, "parameter" + p, value);
        });
    }
};

PioneerDDJFLX6.padFxUpdateLed = function(slotNumber, isLoaded) {
    const note = 0x10 + (slotNumber - 1);
    midi.sendShortMsg(0x97, note, isLoaded ? 0x7F : 0x00);
    midi.sendShortMsg(0x99, note, isLoaded ? 0x7F : 0x00);
};

PioneerDDJFLX6.padFxInit = function() {
    engine.setValue("[EffectRack1_EffectUnit3]", "group_[Channel1]_enable", 1);
    engine.setValue("[EffectRack1_EffectUnit4]", "group_[Channel2]_enable", 1);
    engine.setValue("[EffectRack1_EffectUnit3]", "mix", 1.0);
    engine.setValue("[EffectRack1_EffectUnit4]", "mix", 1.0);
    for (let slot = 1; slot <= 4; slot++) {
        PioneerDDJFLX6.padFxSyncSlot(slot);
    }
};

PioneerDDJFLX6.padFxTogglePressed = function(_channel, _control, value, _status, group) {
    // Hold : actif tant que le pad est enfonce
    engine.setValue(group, "enabled", value > 0 ? 1 : 0);
};

// ============================================================
// SMART CFX (port FLX4, sur les boutons MERGE FX de la FLX6)
// Press = toggle Filter <-> effet creatif (les 4 channels).
// SHIFT+press (actif) = effet creatif suivant.
// ============================================================
PioneerDDJFLX6.kFilterEffectIndex = 17;
PioneerDDJFLX6.kSmartCfxEffects = [
    { name: "Phantom Echo", index: 18 },
    { name: "Reflect Echo", index: 16 },
    { name: "Mobius Echo",  index: 6  },
    { name: "Vaporize",     index: 27 },
    { name: "Noise Chop",   index: 15 },
    { name: "Cyber Jet",    index: 23 },
    { name: "Cyber Pitch",  index: 7  },
    { name: "Twister",      index: 8  },
];
PioneerDDJFLX6.smartCfxActive = false;
PioneerDDJFLX6.smartCfxSelectedIndex = 0;

PioneerDDJFLX6.smartCfxLoadEffect = function(effectIndex) {
    for (let ch = 1; ch <= 4; ch++) {
        engine.setValue("[QuickEffectRack1_[Channel" + ch + "]_Effect1]", "loaded_effect", effectIndex);
    }
};

PioneerDDJFLX6.smartCfxSetLed = function(on) {
    midi.sendShortMsg(0x94, 0x2F, on ? 0x7F : 0x00);
    midi.sendShortMsg(0x95, 0x2F, on ? 0x7F : 0x00);
};

PioneerDDJFLX6.smartCfxButtonPressed = function(_channel, _control, value) {
    if (value === 0) { return; }
    PioneerDDJFLX6.smartCfxActive = !PioneerDDJFLX6.smartCfxActive;
    if (PioneerDDJFLX6.smartCfxActive) {
        const fx = PioneerDDJFLX6.kSmartCfxEffects[PioneerDDJFLX6.smartCfxSelectedIndex];
        PioneerDDJFLX6.smartCfxLoadEffect(fx.index);
    } else {
        PioneerDDJFLX6.smartCfxLoadEffect(PioneerDDJFLX6.kFilterEffectIndex);
    }
    PioneerDDJFLX6.smartCfxSetLed(PioneerDDJFLX6.smartCfxActive);
};

PioneerDDJFLX6.smartCfxShiftPressed = function(_channel, _control, value) {
    if (value === 0) { return; }
    if (!PioneerDDJFLX6.smartCfxActive) { return; }
    PioneerDDJFLX6.smartCfxSelectedIndex =
        (PioneerDDJFLX6.smartCfxSelectedIndex + 1) % PioneerDDJFLX6.kSmartCfxEffects.length;
    const fx = PioneerDDJFLX6.kSmartCfxEffects[PioneerDDJFLX6.smartCfxSelectedIndex];
    PioneerDDJFLX6.smartCfxLoadEffect(fx.index);
};
'''
open(JS, 'w').write(js)

# ================= XML =================
xml = open(XML).read()

def control_block(group, key, desc, status, midino, binding):
    opt = '<script-binding/>' if binding == 'script' else '<normal/>'
    return ('            <control>\n'
            f'                <group>{group}</group>\n'
            f'                <key>{key}</key>\n'
            f'                <description>{desc}</description>\n'
            f'                <status>{status}</status>\n'
            f'                <midino>{midino}</midino>\n'
            '                <options>\n'
            f'                    {opt}\n'
            '                </options>\n'
            '            </control>')

def old_pad_block(ch, preset, status, midino):
    return (r'<control>\s*'
            rf'<group>\[Channel{ch}\];{preset}</group>\s*'
            r'<key>PioneerDDJFLX6\.padFxPressed</key>\s*'
            r'<description>[^<]*</description>\s*'
            rf'<status>{status}</status>\s*'
            rf'<midino>{midino}</midino>\s*'
            r'<options>\s*<script-binding/>\s*</options>\s*'
            r'</control>')

# 1) Decks 1/2 pads 1-4 -> padFxTogglePressed sur Unit3/Unit4
for ch, st, unit in [(1, '0x97', 3), (2, '0x99', 4)]:
    for n in range(1, 5):
        mid = f'0x1{n-1}'
        pat = old_pad_block(ch, n, st, mid)
        new = control_block(f'[EffectRack1_EffectUnit{unit}_Effect{n}]',
                            'PioneerDDJFLX6.padFxTogglePressed',
                            f'PAD FX1 - deck{ch} pad{n} - hold Pad FX slot {n}',
                            st, mid, 'script').strip()
        xml, cnt = re.subn(pat, new, xml)
        check(f'xml: pad{n} deck{ch} -> Unit{unit}', cnt == 1)

# 2) Decks 1/2 pad 5 -> reverseroll
for ch, st in [(1, '0x97'), (2, '0x99')]:
    pat = old_pad_block(ch, 5, st, '0x14')
    new = control_block(f'[Channel{ch}]', 'reverseroll',
                        f'PAD 5 (DECK{ch}) PAD FX1 MODE - hold - Reverse Roll',
                        st, '0x14', 'normal').strip()
    xml, cnt = re.subn(pat, new, xml)
    check(f'xml: pad5 deck{ch} -> reverseroll', cnt == 1)

# 3) Decks 1/2 pads 6-8 -> suppression (comme FLX4)
for ch, st in [(1, '0x97'), (2, '0x99')]:
    for n in range(6, 9):
        mid = f'0x1{n-1}'
        pat = old_pad_block(ch, n, st, mid)
        xml, cnt = re.subn(pat, '', xml)
        check(f'xml: pad{n} deck{ch} supprime', cnt == 1)

# 4) MERGE FX -> Smart CFX (Reverse d'abord, substring !)
cnt = xml.count('PioneerDDJFLX6.mergeEffectSelectorPressedReverse')
check('xml: 2x mergeReverse', cnt == 2)
xml = xml.replace('PioneerDDJFLX6.mergeEffectSelectorPressedReverse',
                  'PioneerDDJFLX6.smartCfxShiftPressed')
cnt = xml.count('PioneerDDJFLX6.mergeEffectSelectorPressed')
check('xml: 2x merge', cnt == 2)
xml = xml.replace('PioneerDDJFLX6.mergeEffectSelectorPressed',
                  'PioneerDDJFLX6.smartCfxButtonPressed')

# 5) PAD FX2 : slip loops 0.125..16 sur les 4 decks (0x50-0x57)
sizes = ['0.125', '0.25', '0.5', '1', '2', '4', '8', '16']
blocks = []
for ch, st in [(1, '0x97'), (2, '0x99'), (3, '0x9B'), (4, '0x9D')]:
    for i, sz in enumerate(sizes):
        blocks.append(control_block(
            f'[Channel{ch}]', f'beatlooproll_{sz}_activate',
            f'PAD {i+1} (DECK{ch}) PAD FX2 MODE - press - Slip Loop {sz} beat(s)',
            st, f'0x5{i}', 'normal'))
check('xml: </controls> unique', xml.count('</controls>') == 1)
xml = xml.replace('</controls>', '\n'.join(blocks) + '\n        </controls>')

open(XML, 'w').write(xml)

print()
print('TOUT OK - fichiers patches' if ok else 'ERREURS - restaure les .bak !')
