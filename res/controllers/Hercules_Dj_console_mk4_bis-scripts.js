// =============================================================================
// Hercules DJ Console MK4 bis - Mixxx 2.5 mapping script
// AI Assistant modified
//
// MODES:
//   Filter Mode      : A2 (0x2D) HOLD (Blinks when filter is active)
//   BeatJump Deck1   : A-1/G#0 TOGGLE (button 0x09, LED 0x14)
//   BeatJump Deck2   : F1/E2 TOGGLE (button 0x1D, LED 0x28)
//   Effect Deck1     : G0 (0x13) TOGGLE
//   Effect Deck2     : Eb2 (0x27) TOGGLE
//   Fast Browse/Shift: G2 (0x2B) HOLD
// =============================================================================

function HerculesMk4() {}

// ---------- Scratch / jog config ----------
HerculesMk4.standardRpm = 33.33;
HerculesMk4.alpha       = 1 / 8;
HerculesMk4.beta        = HerculesMk4.alpha / 20;

HerculesMk4.scratchTickMultiplier = 1; 
HerculesMk4.jogNudgeStep = 0.2; // Noticeable pitch bend adjustments during play       

// ---------- Mode state ----------
HerculesMk4.modeFilterActive   = false;   
HerculesMk4.modeFastBrowseActive = false; 
HerculesMk4.modeBeatjump1Active = false;  
HerculesMk4.modeBeatjump2Active = false;  
HerculesMk4.modeEffect1Active  = false;   
HerculesMk4.modeEffect2Active  = false;   
HerculesMk4.gsharp2Held        = false;   // G#2 (0x2C) held: scroll 50/51 resets deck filter

HerculesMk4.memCueIndex1 = 0; 
HerculesMk4.memCueIndex2 = 0; 
HerculesMk4.NUM_MEMORY_CUES = 8;

HerculesMk4.fxFocused1 = 1; 
HerculesMk4.fxFocused2 = 1; 

// Timers
HerculesMk4.syncTimer1 = 0;
HerculesMk4.syncTimer2 = 0;
HerculesMk4.syncUnlock1 = false;
HerculesMk4.syncUnlock2 = false;
HerculesMk4.g2Timer = 0;
HerculesMk4.blinkTimer = 0;
HerculesMk4.blinkState = false;

// =============================================================================
// INIT / SHUTDOWN
// =============================================================================

HerculesMk4.init = function(id) {
    for (var i = 1; i < 95; i++) {
        midi.sendShortMsg(0x90, i, 0x00);
    }
    midi.sendShortMsg(0x90, 0x0E, 0x7F); // CUE deck1
    midi.sendShortMsg(0x90, 0x22, 0x7F); // CUE deck2

    engine.setValue("[EffectRack1_EffectUnit1]", "group_[Channel1]_enable", 1);
    engine.setValue("[EffectRack1_EffectUnit1]", "group_[Channel2]_enable", 0);

    engine.setValue("[EffectRack1_EffectUnit2]", "group_[Channel2]_enable", 1);
    engine.setValue("[EffectRack1_EffectUnit2]", "group_[Channel1]_enable", 0);

    engine.setValue("[QuickEffectRack1_[Channel1]]", "enabled", 1);
    engine.setValue("[QuickEffectRack1_[Channel2]]", "enabled", 1);
    engine.setValue("[QuickEffectRack1_[Channel1]]", "super1", 0.5);
    engine.setValue("[QuickEffectRack1_[Channel2]]", "super1", 0.5);

    // Auto-reset the filter to neutral whenever a NEW track is loaded on a deck,
    // regardless of how it was loaded (controller button, library double-click,
    // drag & drop, Auto DJ...). track_loaded toggles 0->1 on every load.
    engine.makeConnection("[Channel1]", "track_loaded", HerculesMk4.onTrackLoadedDeck1);
    engine.makeConnection("[Channel2]", "track_loaded", HerculesMk4.onTrackLoadedDeck2);
    // Sync LED: solid if master, blink if synced follower (handled in blinkTimer)
    engine.makeConnection("[Channel1]", "sync_mode", HerculesMk4.updateSyncLED1);
    engine.makeConnection("[Channel2]", "sync_mode", HerculesMk4.updateSyncLED2);

    // Blinking LED Timer for Filter Warning
    HerculesMk4.blinkTimer = engine.beginTimer(500, function() {
        HerculesMk4.blinkState = !HerculesMk4.blinkState;
        
        if (HerculesMk4.modeFilterActive) {
            midi.sendShortMsg(0x90, 0x2D, 0x7F); 
        } else {
            var f1 = engine.getValue("[QuickEffectRack1_[Channel1]]", "super1");
            var f2 = engine.getValue("[QuickEffectRack1_[Channel2]]", "super1");
            var active = (Math.abs(f1 - 0.5) > 0.02 || Math.abs(f2 - 0.5) > 0.02);
            
            midi.sendShortMsg(0x90, 0x2D, active && HerculesMk4.blinkState ? 0x7F : 0x00);
        }
        // Sync follower LEDs blink; master stays solid (set directly in updateSyncLED)
        var s1 = engine.getValue("[Channel1]", "sync_mode");
        if (s1 === 1) {
            midi.sendShortMsg(0x90, 0x12, HerculesMk4.blinkState ? 0x7F : 0x00);
        }
        var s2 = engine.getValue("[Channel2]", "sync_mode");
        if (s2 === 1) {
            midi.sendShortMsg(0x90, 0x26, HerculesMk4.blinkState ? 0x7F : 0x00);
        }
    }, false);
};

// Sync LED handlers: mode 2 = master (solid), mode 1 = follower (blink), 0 = off
HerculesMk4.updateSyncLED1 = function(value, group, control) {
    if (value === 2) {
        midi.sendShortMsg(0x90, 0x12, 0x7F);  // master: solid on
    } else if (value === 0) {
        midi.sendShortMsg(0x90, 0x12, 0x00);  // off
    }
    // value === 1 (follower): handled by blinkTimer
};

HerculesMk4.updateSyncLED2 = function(value, group, control) {
    if (value === 2) {
        midi.sendShortMsg(0x90, 0x26, 0x7F);  // master: solid on
    } else if (value === 0) {
        midi.sendShortMsg(0x90, 0x26, 0x00);  // off
    }
    // value === 1 (follower): handled by blinkTimer
};

HerculesMk4.shutdown = function(id) {
    if (HerculesMk4.blinkTimer) engine.stopTimer(HerculesMk4.blinkTimer);
    for (var i = 1; i < 95; i++) {
        midi.sendShortMsg(0x90, i, 0x00);
    }
};

HerculesMk4.getRateRange = function(group) {
    var r = engine.getValue(group, "rateRange");
    if (!r || r <= 0) r = 0.08; 
    return r;
};

// =============================================================================
// MODE: FILTER (A2 = 0x2D, HOLD)
// =============================================================================

HerculesMk4.modeFilter = function(midino, control, value, status, group) {
    HerculesMk4.modeFilterActive = (value > 0);
    if (!HerculesMk4.modeFilterActive) midi.sendShortMsg(0x90, 0x2D, 0x00);
};

// =============================================================================
// MODE: FAST BROWSE & SHIFT (G2 = 0x2B, HOLD vs SHORT PRESS)
// =============================================================================

HerculesMk4.modeFastBrowse = function(midino, control, value, status, group) {
    if (value) {
        // Press Down: Start timer for Long Press
        HerculesMk4.g2Timer = engine.beginTimer(300, function() {
            HerculesMk4.modeFastBrowseActive = true;
            midi.sendShortMsg(0x90, 0x2B, 0x7F); 
            HerculesMk4.g2Timer = 0;
        }, true);
    } else {
        // Release Up
        if (HerculesMk4.g2Timer !== 0) {
            // Short press: jump focus straight to tracklist and pick the 1st song
            engine.stopTimer(HerculesMk4.g2Timer);
            HerculesMk4.g2Timer = 0;
            engine.setValue("[Library]", "focused_widget", 2); // 2 = Tracklist
            engine.setValue("[Library]", "MoveDown", 1);       // Force select top item
            engine.setValue("[Library]", "MoveDown", 0);
        } else {
            // Long press released: Deactivate mode
            HerculesMk4.modeFastBrowseActive = false;
            midi.sendShortMsg(0x90, 0x2B, 0x00); 
        }
    }
};

// =============================================================================
// MODIFIER: G#2 (0x2C, HOLD)
// While held, turning encoder 50 resets Deck1 filter to neutral, encoder 51 Deck2.
// =============================================================================

HerculesMk4.gsharp2FilterReset = function(midino, control, value, status, group) {
    HerculesMk4.gsharp2Held = (value > 0);
};

// =============================================================================
// MODE: BEATJUMP DECK1 
// =============================================================================

HerculesMk4.modeBeatjumpDeck1Trigger = function(midino, control, value, status, group) {
    if (!value) return; 
    HerculesMk4.modeBeatjump1Active = !HerculesMk4.modeBeatjump1Active;
    midi.sendShortMsg(0x90, 0x14, HerculesMk4.modeBeatjump1Active ? 0x7F : 0x00);
};

HerculesMk4.modeBeatjumpDeck1 = function(midino, control, value, status, group) {
    HerculesMk4.modeBeatjump1Active = (value > 0);
};

// =============================================================================
// MODE: BEATJUMP DECK2 
// =============================================================================

HerculesMk4.modeBeatjumpDeck2Trigger = function(midino, control, value, status, group) {
    if (!value) return;
    HerculesMk4.modeBeatjump2Active = !HerculesMk4.modeBeatjump2Active;
    midi.sendShortMsg(0x90, 0x28, HerculesMk4.modeBeatjump2Active ? 0x7F : 0x00);
};

HerculesMk4.modeBeatjumpDeck2 = function(midino, control, value, status, group) {
    HerculesMk4.modeBeatjump2Active = (value > 0);
};

// =============================================================================
// MODE: EFFECT DECK1 (G0 = 0x13, TOGGLE)
// =============================================================================

HerculesMk4.modeEffectDeck1Toggle = function(midino, control, value, status, group) {
    if (!value) return;
    HerculesMk4.modeEffect1Active = !HerculesMk4.modeEffect1Active;
    midi.sendShortMsg(0x90, 0x13, HerculesMk4.modeEffect1Active ? 0x7F : 0x00);

    var slot = HerculesMk4.fxFocused1;
    var fxGroup = "[EffectRack1_EffectUnit1_Effect" + slot + "]";
    engine.setValue(fxGroup, "enabled", HerculesMk4.modeEffect1Active ? 1 : 0);
};

// =============================================================================
// MODE: EFFECT DECK2 (Eb2 = 0x27, TOGGLE)
// =============================================================================

HerculesMk4.modeEffectDeck2Toggle = function(midino, control, value, status, group) {
    if (!value) return;
    HerculesMk4.modeEffect2Active = !HerculesMk4.modeEffect2Active;
    midi.sendShortMsg(0x90, 0x27, HerculesMk4.modeEffect2Active ? 0x7F : 0x00);

    var slot = HerculesMk4.fxFocused2;
    var fxGroup = "[EffectRack1_EffectUnit2_Effect" + slot + "]";
    engine.setValue(fxGroup, "enabled", HerculesMk4.modeEffect2Active ? 1 : 0);
};

// =============================================================================
// SYNC DECK1 (F#0 = 0x12)
// =============================================================================

HerculesMk4.syncDeck1 = function(midino, control, value, status, group) {
    if (HerculesMk4.modeFilterActive) {
        if (value) {
            engine.setValue("[Channel1]", "sync_master", 1);
            engine.setValue("[Channel2]", "sync_master", 0);
        }
        return;
    }

    var isLocked = engine.getValue("[Channel1]", "sync_enabled");

    if (value) { 
        if (isLocked) {
            engine.setValue("[Channel1]", "sync_enabled", 0);
            HerculesMk4.syncUnlock1 = true;
        } else {
            engine.setValue("[Channel1]", "sync_enabled", 1);
            HerculesMk4.syncUnlock1 = false;
            HerculesMk4.syncTimer1 = engine.beginTimer(500, function() {
                HerculesMk4.syncTimer1 = 0; 
            }, true);
        }
    } else { 
        if (HerculesMk4.syncUnlock1) return; 
        if (HerculesMk4.syncTimer1 !== 0) {
            engine.stopTimer(HerculesMk4.syncTimer1);
            HerculesMk4.syncTimer1 = 0;
            engine.setValue("[Channel1]", "sync_enabled", 0);
        }
    }
};

// =============================================================================
// SYNC DECK2 (D2 = 0x26)
// =============================================================================

HerculesMk4.syncDeck2 = function(midino, control, value, status, group) {
    if (HerculesMk4.modeFilterActive) {
        if (value) {
            engine.setValue("[Channel2]", "sync_master", 1);
            engine.setValue("[Channel1]", "sync_master", 0);
        }
        return;
    }

    var isLocked = engine.getValue("[Channel2]", "sync_enabled");

    if (value) {
        if (isLocked) {
            engine.setValue("[Channel2]", "sync_enabled", 0);
            HerculesMk4.syncUnlock2 = true;
        } else {
            engine.setValue("[Channel2]", "sync_enabled", 1);
            HerculesMk4.syncUnlock2 = false;
            HerculesMk4.syncTimer2 = engine.beginTimer(500, function() {
                HerculesMk4.syncTimer2 = 0; 
            }, true);
        }
    } else { 
        if (HerculesMk4.syncUnlock2) return; 
        if (HerculesMk4.syncTimer2 !== 0) {
            engine.stopTimer(HerculesMk4.syncTimer2);
            HerculesMk4.syncTimer2 = 0;
            engine.setValue("[Channel2]", "sync_enabled", 0);
        }
    }
};

// =============================================================================
// CUE BUTTONS 
// =============================================================================

HerculesMk4.cueButtonDeck1 = function(midino, control, value, status, group) {
    if (HerculesMk4.modeFilterActive) {
        if (value) engine.setValue("[Channel1]", "playposition", 0.0);
        return;
    }
    engine.setValue("[Channel1]", "cue_default", value ? 1 : 0);
};

HerculesMk4.cueButtonDeck2 = function(midino, control, value, status, group) {
    if (HerculesMk4.modeFilterActive) {
        if (value) engine.setValue("[Channel2]", "playposition", 0.0);
        return;
    }
    engine.setValue("[Channel2]", "cue_default", value ? 1 : 0);
};

// =============================================================================
// C0 DECK1 (0x0C)
// =============================================================================

HerculesMk4.c0Deck1 = function(midino, control, value, status, group) {
    if (!value) return;
    if (HerculesMk4.modeBeatjump1Active) {
        engine.setValue("[Channel1]", "beatjump_64_backward", 1);
        engine.setValue("[Channel1]", "beatjump_64_backward", 0);
    } else {
        engine.setValue("[Channel1]", "reloop_toggle", 1);
        engine.setValue("[Channel1]", "reloop_toggle", 0);
    }
};

// =============================================================================
// C#0 DECK1 (0x0D)
// =============================================================================

HerculesMk4.csharp0Deck1 = function(midino, control, value, status, group) {
    if (!value) return;
    if (HerculesMk4.modeBeatjump1Active) {
        engine.setValue("[Channel1]", "beatjump_64_forward", 1);
        engine.setValue("[Channel1]", "beatjump_64_forward", 0);
        return;
    }
    HerculesMk4._memoryCueAction("[Channel1]", 1);
};

// =============================================================================
// G#1 DECK2 (0x20)
// =============================================================================

HerculesMk4.gsharp1Deck2 = function(midino, control, value, status, group) {
    if (!value) return;
    if (HerculesMk4.modeBeatjump2Active) {
        engine.setValue("[Channel2]", "beatjump_64_backward", 1);
        engine.setValue("[Channel2]", "beatjump_64_backward", 0);
    } else {
        engine.setValue("[Channel2]", "reloop_toggle", 1);
        engine.setValue("[Channel2]", "reloop_toggle", 0);
    }
};

// =============================================================================
// A1 DECK2 (0x21)
// =============================================================================

HerculesMk4.a1Deck2 = function(midino, control, value, status, group) {
    if (!value) return;
    if (HerculesMk4.modeBeatjump2Active) {
        engine.setValue("[Channel2]", "beatjump_64_forward", 1);
        engine.setValue("[Channel2]", "beatjump_64_forward", 0);
        return;
    }
    HerculesMk4._memoryCueAction("[Channel2]", 2);
};

// =============================================================================
// MEMORY CUE ACTION 
// =============================================================================

HerculesMk4._memoryCueAction = function(ch, deckIdx) {
    var isPlaying = engine.getValue(ch, "play");
    var n = HerculesMk4.NUM_MEMORY_CUES;

    var atCueSlot = -1;
    for (var s = 1; s <= n; s++) {
        if (engine.getValue(ch, "hotcue_" + s + "_enabled")) {
            var pos = engine.getValue(ch, "hotcue_" + s + "_position");
            var playpos = engine.getValue(ch, "playposition");
            var trackSamples = engine.getValue(ch, "track_samples");
            if (trackSamples > 0) {
                var cuePlaypos = pos / trackSamples;
                if (Math.abs(cuePlaypos - playpos) < 0.002) {
                    atCueSlot = s;
                    break;
                }
            }
        }
    }

    if (HerculesMk4.modeFilterActive && atCueSlot !== -1) {
        engine.setValue(ch, "hotcue_" + atCueSlot + "_clear", 1);
        engine.setValue(ch, "hotcue_" + atCueSlot + "_clear", 0);
        return;
    }

    if (!isPlaying && atCueSlot === -1) {
        var freeSlot = -1;
        for (var f = 1; f <= n; f++) {
            if (!engine.getValue(ch, "hotcue_" + f + "_enabled")) {
                freeSlot = f;
                break;
            }
        }
        if (freeSlot !== -1) {
            engine.setValue(ch, "hotcue_" + freeSlot + "_set", 1);
            engine.setValue(ch, "hotcue_" + freeSlot + "_set", 0);
            return;
        }
    }

    var idxVar = (deckIdx === 1) ? "memCueIndex1" : "memCueIndex2";
    var currentIdx = HerculesMk4[idxVar];

    var enabledSlots = [];
    for (var e = 1; e <= n; e++) {
        if (engine.getValue(ch, "hotcue_" + e + "_enabled")) {
            enabledSlots.push(e);
        }
    }

    if (enabledSlots.length === 0) return;

    currentIdx = (currentIdx + 1) % enabledSlots.length;
    HerculesMk4[idxVar] = currentIdx;

    var targetSlot = enabledSlots[currentIdx];
    engine.setValue(ch, "hotcue_" + targetSlot + "_goto", 1);
    engine.setValue(ch, "hotcue_" + targetSlot + "_goto", 0);
};

// =============================================================================
// RATE RANGE ADJUSTMENT HELPER
// =============================================================================

HerculesMk4.adjustRateRange = function(group, direction) {
    var ranges = [0.04, 0.06, 0.08, 0.10, 0.16, 0.25, 0.50, 1.0]; 
    var current = engine.getValue(group, "rateRange");
    
    var idx = 0;
    var minDist = 999;
    for (var i = 0; i < ranges.length; i++) {
        var dist = Math.abs(ranges[i] - current);
        if (dist < minDist) {
            minDist = dist;
            idx = i;
        }
    }
    
    idx += direction;
    if (idx < 0) idx = 0;
    if (idx >= ranges.length) idx = ranges.length - 1;
    engine.setValue(group, "rateRange", ranges[idx]);
};

// =============================================================================
// FX CONTROL - Prev / Next with Auto Disable & Rate Range Overrides
// =============================================================================

HerculesMk4.fxPrevDeck1 = function(midino, control, value, status, group) {
    if (!value) return;
    if (HerculesMk4.modeFastBrowseActive) { HerculesMk4.adjustRateRange("[Channel1]", -1); return; }
    if (HerculesMk4.modeFilterActive) { HerculesMk4._fxParam2Step("[EffectRack1_EffectUnit1]", HerculesMk4.fxFocused1, -1); return; }
    HerculesMk4._fxPrevEffect(1);
};

HerculesMk4.fxNextDeck1 = function(midino, control, value, status, group) {
    if (!value) return;
    if (HerculesMk4.modeFastBrowseActive) { HerculesMk4.adjustRateRange("[Channel1]", 1); return; }
    if (HerculesMk4.modeFilterActive) { HerculesMk4._fxParam2Step("[EffectRack1_EffectUnit1]", HerculesMk4.fxFocused1, 1); return; }
    HerculesMk4._fxNextEffect(1);
};

HerculesMk4.fxPrevDeck2 = function(midino, control, value, status, group) {
    if (!value) return;
    if (HerculesMk4.modeFastBrowseActive) { HerculesMk4.adjustRateRange("[Channel2]", -1); return; }
    if (HerculesMk4.modeFilterActive) { HerculesMk4._fxParam2Step("[EffectRack1_EffectUnit2]", HerculesMk4.fxFocused2, -1); return; }
    HerculesMk4._fxPrevEffect(2);
};

HerculesMk4.fxNextDeck2 = function(midino, control, value, status, group) {
    if (!value) return;
    if (HerculesMk4.modeFastBrowseActive) { HerculesMk4.adjustRateRange("[Channel2]", 1); return; }
    if (HerculesMk4.modeFilterActive) { HerculesMk4._fxParam2Step("[EffectRack1_EffectUnit2]", HerculesMk4.fxFocused2, 1); return; }
    HerculesMk4._fxNextEffect(2);
};

HerculesMk4._fxPrevEffect = function(unit) {
    var oldSlot = (unit === 1) ? HerculesMk4.fxFocused1 : HerculesMk4.fxFocused2;
    engine.setValue("[EffectRack1_EffectUnit" + unit + "_Effect" + oldSlot + "]", "enabled", 0); 

    var slot = oldSlot - 1;
    if (slot < 1) slot = 3;
    if (unit === 1) HerculesMk4.fxFocused1 = slot;
    else            HerculesMk4.fxFocused2 = slot;
    engine.setValue("[EffectRack1_EffectUnit" + unit + "]", "focused_effect", slot);
};

HerculesMk4._fxNextEffect = function(unit) {
    var oldSlot = (unit === 1) ? HerculesMk4.fxFocused1 : HerculesMk4.fxFocused2;
    engine.setValue("[EffectRack1_EffectUnit" + unit + "_Effect" + oldSlot + "]", "enabled", 0); 

    var slot = oldSlot + 1;
    if (slot > 3) slot = 1;
    if (unit === 1) HerculesMk4.fxFocused1 = slot;
    else            HerculesMk4.fxFocused2 = slot;
    engine.setValue("[EffectRack1_EffectUnit" + unit + "]", "focused_effect", slot);
};

HerculesMk4._fxParam2Step = function(unitGroup, slot, direction) {
    var fxGroup = unitGroup.replace("]", "_Effect" + slot + "]");
    var val = engine.getValue(fxGroup, "parameter2"); 
    val = val + ((1.0 / 16.0) * direction);
    if (val < 0.0) val = 0.0;
    if (val > 1.0) val = 1.0;
    engine.setValue(fxGroup, "parameter2", val);
};

// =============================================================================
// ENCODER CC48 & 49: Jog Wheels
// =============================================================================

HerculesMk4.scratchTimer1 = 0;
HerculesMk4.scratchTimer2 = 0;

HerculesMk4.encoder48 = function(midino, control, value, status, group) {
    var direction = (value < 64) ? value : (value - 128);

    if (HerculesMk4.modeFastBrowseActive) {
        var steps = Math.abs(direction);
        var cmd = (direction > 0) ? "MoveDown" : "MoveUp";
        for (var i = 0; i < steps; i++) {
            engine.setValue("[Library]", cmd, 1);
            engine.setValue("[Library]", cmd, 0);
        }
        return;
    }

    var isPlaying = engine.getValue("[Channel1]", "play");
    if (!isPlaying) {
        if (!engine.isScratching(1)) {
            engine.scratchEnable(1, 128, HerculesMk4.standardRpm, HerculesMk4.alpha, HerculesMk4.beta);
        }
        if (HerculesMk4.scratchTimer1 !== 0) {
            engine.stopTimer(HerculesMk4.scratchTimer1);
            HerculesMk4.scratchTimer1 = 0;
        }
        engine.scratchTick(1, direction * HerculesMk4.scratchTickMultiplier);
        HerculesMk4.scratchTimer1 = engine.beginTimer(20, function() {
            engine.scratchDisable(1);
            HerculesMk4.scratchTimer1 = 0;
        }, true);
    } else {
        engine.setValue("[Channel1]", "jog", direction * HerculesMk4.jogNudgeStep);
    }
};

HerculesMk4.encoder49 = function(midino, control, value, status, group) {
    var direction = (value < 64) ? value : (value - 128);

    if (HerculesMk4.modeFastBrowseActive) {
        var steps = Math.abs(direction);
        var cmd = (direction > 0) ? "MoveDown" : "MoveUp";
        for (var i = 0; i < steps; i++) {
            engine.setValue("[Library]", cmd, 1);
            engine.setValue("[Library]", cmd, 0);
        }
        return;
    }

    var isPlaying = engine.getValue("[Channel2]", "play");
    if (!isPlaying) {
        if (!engine.isScratching(2)) {
            engine.scratchEnable(2, 128, HerculesMk4.standardRpm, HerculesMk4.alpha, HerculesMk4.beta);
        }
        if (HerculesMk4.scratchTimer2 !== 0) {
            engine.stopTimer(HerculesMk4.scratchTimer2);
            HerculesMk4.scratchTimer2 = 0;
        }
        engine.scratchTick(2, direction * HerculesMk4.scratchTickMultiplier);
        HerculesMk4.scratchTimer2 = engine.beginTimer(20, function() {
            engine.scratchDisable(2);
            HerculesMk4.scratchTimer2 = 0;
        }, true);
    } else {
        engine.setValue("[Channel2]", "jog", direction * HerculesMk4.jogNudgeStep);
    }
};

// =============================================================================
// ENCODERS 50 & 51: BPM / FX Depth / Filter / Pregain
// =============================================================================

HerculesMk4.encoder50 = function(midino, control, value, status, group) {
    var baseDir = (value < 64) ? 1 : -1;

    // G#2 held: any turn snaps Deck1 filter back to neutral (takes priority).
    if (HerculesMk4.gsharp2Held) {
        engine.setValue("[QuickEffectRack1_[Channel1]]", "super1", 0.5);
        return;
    }

    if (HerculesMk4.modeFastBrowseActive) {
        var gain1 = engine.getValue("[Channel1]", "pregain");
        gain1 += baseDir * (3.0 / 128.0); 
        if (gain1 < 0.0) gain1 = 0.0;
        if (gain1 > 4.0) gain1 = 4.0;
        engine.setValue("[Channel1]", "pregain", gain1);
        return;
    }

    if (HerculesMk4.modeFilterActive) {
        var fgroup1 = "[QuickEffectRack1_[Channel1]]";
        var filterVal = engine.getValue(fgroup1, "super1");
        filterVal += baseDir * (1.0 / 64.0); 
        if (filterVal < 0.0) filterVal = 0.0;
        if (filterVal > 1.0) filterVal = 1.0;
        engine.setValue(fgroup1, "super1", filterVal);
        return;
    }

    if (HerculesMk4.modeEffect1Active) {
        var slot = HerculesMk4.fxFocused1;
        var fxGroup = "[EffectRack1_EffectUnit1_Effect" + slot + "]";
        var depth = engine.getValue(fxGroup, "meta");
        depth += baseDir * (3.0 / 128.0); 
        if (depth < 0.0) depth = 0.0;
        if (depth > 1.0) depth = 1.0;
        engine.setValue(fxGroup, "meta", depth);
        return;
    }

    var direction = -baseDir; 
    var rateStep = 0.002 / 0.06; 
    var rate = engine.getValue("[Channel1]", "rate");
    rate += direction * rateStep;
    if (rate < -1.0) rate = -1.0;
    if (rate > 1.0) rate = 1.0;
    engine.setValue("[Channel1]", "rate", rate);
};

HerculesMk4.encoder51 = function(midino, control, value, status, group) {
    var baseDir = (value < 64) ? 1 : -1;

    // G#2 held: any turn snaps Deck2 filter back to neutral (takes priority).
    if (HerculesMk4.gsharp2Held) {
        engine.setValue("[QuickEffectRack1_[Channel2]]", "super1", 0.5);
        return;
    }

    if (HerculesMk4.modeFastBrowseActive) {
        var gain2 = engine.getValue("[Channel2]", "pregain");
        gain2 += baseDir * (3.0 / 128.0); 
        if (gain2 < 0.0) gain2 = 0.0;
        if (gain2 > 4.0) gain2 = 4.0;
        engine.setValue("[Channel2]", "pregain", gain2);
        return;
    }

    if (HerculesMk4.modeFilterActive) {
        var fgroup2 = "[QuickEffectRack1_[Channel2]]";
        var filterVal = engine.getValue(fgroup2, "super1");
        filterVal += baseDir * (1.0 / 64.0); 
        if (filterVal < 0.0) filterVal = 0.0;
        if (filterVal > 1.0) filterVal = 1.0;
        engine.setValue(fgroup2, "super1", filterVal);
        return;
    }

    if (HerculesMk4.modeEffect2Active) {
        var slot = HerculesMk4.fxFocused2;
        var fxGroup = "[EffectRack1_EffectUnit2_Effect" + slot + "]";
        var depth = engine.getValue(fxGroup, "meta");
        depth += baseDir * (3.0 / 128.0); 
        if (depth < 0.0) depth = 0.0;
        if (depth > 1.0) depth = 1.0;
        engine.setValue(fxGroup, "meta", depth);
        return;
    }

    var direction = -baseDir;
    var rateStep = 0.002 / 0.06;
    var rate = engine.getValue("[Channel2]", "rate");
    rate += direction * rateStep;
    if (rate < -1.0) rate = -1.0;
    if (rate > 1.0) rate = 1.0;
    engine.setValue("[Channel2]", "rate", rate);
};

// =============================================================================
// LOAD & PFL (With Auto-Filter-Reset logic added)
// =============================================================================

// Connection callbacks: fire on ANY track load (library, drag, Auto DJ, button).
HerculesMk4.onTrackLoadedDeck1 = function(value, group, control) {
    if (value) {
        engine.setValue("[QuickEffectRack1_[Channel1]]", "super1", 0.5);
        engine.setValue("[Channel1]", "rate", 0);
    }
};

HerculesMk4.onTrackLoadedDeck2 = function(value, group, control) {
    if (value) {
        engine.setValue("[QuickEffectRack1_[Channel2]]", "super1", 0.5);
        engine.setValue("[Channel2]", "rate", 0);
    }
};

HerculesMk4.loadTrack = function(midino, control, value, status, group) {
    // Just issue the load command and let Mixxx's own "Loading a track into a
    // playing deck" preference decide whether it's allowed. The filter + rate
    // reset live in the track_loaded connection below, so they only fire when a
    // track actually loads (never on a refused load into a playing deck).
    engine.setValue(group, "LoadSelectedTrack", value ? 1 : 0);
};

HerculesMk4.pfl = function(midino, control, value, status, group) {
    if (value) {
        engine.setValue(group, "pfl", engine.getValue(group, "pfl") ? 0 : 1);
    }
};