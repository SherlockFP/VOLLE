'use strict';
// Shared JSON-file persistence for the server's file-backed stores.
// Reads never turn a damaged file into an empty store: only a missing file is
// "empty". A damaged file is kept as <file>.corrupt-<ts>, the rolling <file>.bak
// is tried, and otherwise the constructor throws so the server refuses to start.
const fs = require('fs');
const path = require('path');

function parseValid(text, isValid) {
    const parsed = JSON.parse(text);
    if (!isValid(parsed)) throw new Error('unexpected JSON root');
    return parsed;
}

function readJsonFile(filePath, { isValid, empty }) {
    let text;
    try { text = fs.readFileSync(filePath, 'utf8'); }
    catch (error) {
        if (error?.code === 'ENOENT') return empty();
        throw error;
    }
    try { return parseValid(text, isValid); }
    catch (error) {
        const quarantined = `${filePath}.corrupt-${Date.now()}`;
        fs.renameSync(filePath, quarantined);
        console.error(`[storage] ${filePath} is unreadable (${error.message}); kept as ${quarantined}`);
        const backup = `${filePath}.bak`;
        let restored;
        try { restored = parseValid(fs.readFileSync(backup, 'utf8'), isValid); }
        catch (backupError) {
            throw new Error(`${filePath} is unreadable and no usable backup exists (${backupError.message}); `
                + `refusing to start with empty data. Damaged file kept as ${quarantined}.`);
        }
        // Put the backup back in place so a crash before the next save cannot start empty.
        fs.copyFileSync(backup, filePath);
        console.error(`[storage] ${filePath} restored from ${backup}`);
        return restored;
    }
}

// Atomic replace (temp + rename) that keeps the previous file as <file>.bak.
function writeJsonAtomic(filePath, data, space) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const temp = `${filePath}.${process.pid}.tmp`;
    try { fs.writeFileSync(temp, JSON.stringify(data, null, space)); }
    catch (error) {
        fs.rmSync(temp, { force: true });
        throw error;
    }
    replaceKeepingBackup(temp, filePath);
}

function replaceKeepingBackup(temp, filePath) {
    const backup = `${filePath}.bak`;
    try {
        fs.rmSync(backup, { force: true });
        fs.linkSync(filePath, backup); // hard link: the old inode survives the rename below
    } catch (error) {
        if (error?.code !== 'ENOENT') {
            try { fs.copyFileSync(filePath, backup); } catch {}
        }
    }
    fs.renameSync(temp, filePath);
}

// Put an id -> record map back to what is on disk, mutating record objects in
// place because callers hold references to them across a request.
function rollbackRecords(records, filePath) {
    let saved;
    try { saved = JSON.parse(fs.readFileSync(filePath, 'utf8')); }
    catch (error) {
        if (error?.code !== 'ENOENT') {
            console.error(`[storage] rollback of ${filePath} failed: ${error.message}`);
            return;
        }
        saved = {};
    }
    for (const id of Object.keys(records)) if (!Object.hasOwn(saved, id)) delete records[id];
    for (const [id, value] of Object.entries(saved)) {
        const current = records[id];
        if (current && typeof current === 'object' && value && typeof value === 'object' && !Array.isArray(value)) {
            for (const key of Object.keys(current)) delete current[key];
            Object.assign(current, value);
        } else records[id] = value;
    }
}

// Save an id -> record map; if the write fails, memory is rolled back to the
// last persisted state so a later unrelated save cannot commit the failed change.
function saveRecords(filePath, records, space = 2) {
    try { writeJsonAtomic(filePath, records, space); }
    catch (error) {
        console.error(`[storage] save of ${filePath} failed: ${error.message}`);
        rollbackRecords(records, filePath);
        throw error;
    }
}

const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);

module.exports = { readJsonFile, writeJsonAtomic, replaceKeepingBackup, rollbackRecords, saveRecords, isPlainObject };
