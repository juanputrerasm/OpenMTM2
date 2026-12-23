import { engineSoundName, engineSoundOf, isFlagKey, isPartKey, isTr2Name, newEngineSounds, newFlag, newPart, readFlagKey, readPartKey, MTM_MAX_FLAGS, MTM_MAX_PARTS, } from "./tr2.js";
/** The four wheel anchor keys: front pair first, right before left, as the TRK lists them. */
export const MTM_WHEEL_KEYS = [
    "faxle.rtire.static_bpos",
    "faxle.ltire.static_bpos",
    "raxle.rtire.static_bpos",
    "raxle.ltire.static_bpos",
];
/** The .CPT named by a TRK's last two non-blank lines, `COCKPIT` then the file name, or null. */
export function mtmTrkCockpit(lines) {
    const kept = lines.map((l) => l.trim()).filter((l) => l !== "");
    if (kept.length < 2 || kept[kept.length - 2].toUpperCase() !== "COCKPIT")
        return null;
    const name = kept[kept.length - 1];
    return name.length >= 5 && name.length <= 31 && !/[\\/:]/.test(name) ? name : null;
}
/**
 * Parse an MTM1/MTM2 TRK already split by `truckManifestLines`.
 *
 * Any line set that is not an MTM2 header is read as MTM1, the headerless dialect; use
 * `detectTruckManifest` first to refuse Evo and CPR manifests.
 *
 * `sourceName` settles MTM2.2, which the extension decides: a `.TR2` without an "MTM2.2" header
 * throws, and "MTM2.2" under any other extension is an MTM2.1 truck without parts. Without a
 * name the header is believed.
 */
export function parseMtmTrkLines(input, sourceName) {
    const lines = [...input];
    const headerLine = lines[0] ?? "";
    const upperHeader = headerLine.toUpperCase();
    const isMtm2 = upperHeader.startsWith("MTM2");
    const saysTr2 = upperHeader.startsWith("MTM2.2");
    if (sourceName !== undefined && isTr2Name(sourceName) && !saysTr2) {
        throw new Error(`${sourceName}: a .TR2 must open with an "MTM2.2" header, not "${headerLine.slice(0, 40)}".`);
    }
    const isTr2 = saysTr2 && (sourceName === undefined || isTr2Name(sourceName));
    const isMtm1 = !isMtm2 && upperHeader.startsWith("TRUCKNAME");
    if (isMtm2 || isMtm1)
        lines.shift();
    const truckName = lines.shift() ?? "";
    const trk = {
        dialect: isMtm1 ? "MTM1" : isTr2 ? "MTM2.2" : saysTr2 || upperHeader.startsWith("MTM2.1") ? "MTM2.1" : "MTM2",
        header: isMtm2 ? headerLine : null,
        truckName,
        truckModelBaseName: null,
        tireModelBaseName: null,
        axleModelName: null,
        shockTextureName: null,
        barTextureName: null,
        axlebarOffset: null,
        superiorAxlebarOffset: null,
        driveshaftPos: null,
        wheelAnchors: {},
        scrapePoints: [],
        instrumentCluster: null,
        waveFiles: [],
        numberOfLights: null,
        lights: [],
        cockpit: mtmTrkCockpit(input),
        parts: [],
        partsIgnored: 0,
        flags: [],
        flagsIgnored: 0,
        engineSounds: newEngineSounds(),
        unknownFields: {},
    };
    const lights = [];
    const partialAnchors = new Map();
    // The open part block, until a label that is not a part key ends it.
    let part = null;
    // The open flag block, likewise.
    let flag = null;
    const soundsRead = new Set();
    for (let i = 0; i < lines.length; i++) {
        const label = lines[i];
        const value = lines[i + 1] ?? "";
        if (isTr2) {
            if (label === "truckPartModelBaseName") {
                part = newPart(value);
                flag = null;
                if (trk.parts.length < MTM_MAX_PARTS)
                    trk.parts.push(part);
                else
                    trk.partsIgnored++;
                i++;
                continue;
            }
            if (!isPartKey(label))
                part = null;
            else if (part && readPartKey(part, label, value)) {
                i++;
                continue;
            }
            if (label === "truckFlagTextureName") {
                flag = newFlag(value);
                if (trk.flags.length < MTM_MAX_FLAGS)
                    trk.flags.push(flag);
                else
                    trk.flagsIgnored++;
                i++;
                continue;
            }
            if (!isFlagKey(label))
                flag = null;
            else if (flag && readFlagKey(flag, label, value)) {
                i++;
                continue;
            }
            const sound = engineSoundOf(label);
            if (sound) {
                // Of a label that is repeated the first counts.
                if (!soundsRead.has(label))
                    trk.engineSounds[sound] = engineSoundName(sound, value);
                soundsRead.add(label);
                i++;
                continue;
            }
        }
        if (label === "truckModelBaseName" || label === "truckModelName") {
            trk.truckModelBaseName = value;
            i++;
            continue;
        }
        if (label === "tireModelBaseName" || label === "tireModelName") {
            trk.tireModelBaseName = value;
            i++;
            continue;
        }
        if (label === "axleModelName") {
            trk.axleModelName = value;
            i++;
            continue;
        }
        if (label === "shockTextureName") {
            trk.shockTextureName = value;
            i++;
            continue;
        }
        if (label === "barTextureName") {
            trk.barTextureName = value;
            i++;
            continue;
        }
        if (label === "axlebarOffset") {
            trk.axlebarOffset = vec3(value);
            i++;
            continue;
        }
        if (label === "superiorAxlebarOffset") {
            const [frontAxleY = "0", rearAxleY = "0", middleY = "0"] = value.split(",");
            trk.superiorAxlebarOffset = { frontAxleY: float(frontAxleY), rearAxleY: float(rearAxleY), middleY: float(middleY) };
            i++;
            continue;
        }
        if (label === "driveshaftPos") {
            trk.driveshaftPos = vec3(value);
            i++;
            continue;
        }
        if (label.startsWith("Scrape point ")) {
            trk.scrapePoints.push(vec3(value));
            i++;
            continue;
        }
        if (label === "Instrument Cluster") {
            trk.instrumentCluster = value;
            i++;
            continue;
        }
        if (label === "Wave File") {
            trk.waveFiles.push(value);
            i++;
            while (i + 1 < lines.length && !isMtmTrkLabel(lines[i + 1], isTr2))
                trk.waveFiles.push(lines[++i]);
            continue;
        }
        if (label === "Number of Lights") {
            trk.numberOfLights = Number.parseInt(value, 10) || 0;
            i++;
            continue;
        }
        const lightMatch = label.match(/^Light (\d+) /);
        if (lightMatch) {
            const index = Number.parseInt(lightMatch[1], 10);
            while (lights.length <= index)
                lights.push(null);
            const light = (lights[index] ??= { index, propertyLabels: [] });
            const property = label.slice(lightMatch[0].length).trim();
            light.propertyLabels.push(property);
            if (property.startsWith("body axis pos")) {
                const parts = value.split(",").map((v) => float(v));
                light.pos = { x: parts[0] ?? 0, y: parts[1] ?? 0, z: parts[2] ?? 0 };
                light.bitmapRadius = parts[3] ?? null;
            }
            else if (property.startsWith("type")) {
                light.type = Number.parseInt(value, 10) || 0;
            }
            else if (property.startsWith("heading")) {
                const parts = value.split(",").map((v) => float(v));
                light.heading = parts[0] ?? 0;
                light.pitch = parts[1] ?? 0;
                light.spinSpeed = parts[2] ?? 0;
            }
            else if (property.startsWith("cone:")) {
                const parts = value.split(",");
                light.coneLength = float(parts[0]);
                light.coneBaseRadius = float(parts[1]);
                light.coneRimRadius = float(parts[2]);
                light.coneTexture = (parts[3] ?? "").trim();
            }
            else if (property.startsWith("source:")) {
                light.sourceBitmap = value.trim();
            }
            else if (property.startsWith("ms on")) {
                const [on, off] = value.split(",").map((v) => Number.parseInt(v, 10) || 0);
                light.msOn = on;
                light.msOff = off;
            }
            i++;
            continue;
        }
        const axisMatch = label.match(/^(.*)\.(x|y|z)$/i);
        if (axisMatch) {
            const key = axisMatch[1];
            const axis = axisMatch[2].toLowerCase();
            const current = partialAnchors.get(key) ?? { x: 0, y: 0, z: 0 };
            current[axis] = float(value);
            partialAnchors.set(key, current);
            i++;
            continue;
        }
        trk.unknownFields[label] = value;
        i++;
    }
    for (const [key, vec] of partialAnchors)
        trk.wheelAnchors[key] = vec;
    trk.lights = lights.filter((light) => light !== null);
    return trk;
}
/** The labels that end a "Wave File" run; a .TR2's flags and engine sounds only do in a .TR2. */
function isMtmTrkLabel(line, isTr2) {
    if (isTr2 && (line === "truckFlagTextureName" || /^flag(Pos|Pole|Size|Part)$/.test(line) || engineSoundOf(line)))
        return true;
    return line === "truckModelBaseName" || line === "truckModelName" || line === "tireModelBaseName"
        || line === "tireModelName" || line === "axleModelName" || line === "shockTextureName"
        || line === "barTextureName" || line === "axlebarOffset" || line === "superiorAxlebarOffset"
        || line === "driveshaftPos" || line === "Instrument Cluster" || line === "Wave File"
        || line === "Number of Lights" || line === "truckPartModelBaseName" || line.startsWith("Scrape point ") || /^Light \d+ /.test(line)
        || /^(.*)\.(x|y|z)$/i.test(line);
}
/** `parseFloat(v) || 0`: NaN and -0 become 0, as every copy of this reader has always read them. */
function float(value) {
    return Number.parseFloat(value ?? "") || 0;
}
function vec3(value) {
    const [x = "0", y = "0", z = "0"] = value.split(",");
    return { x: float(x), y: float(y), z: float(z) };
}
