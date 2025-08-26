import type { Vehicle, ServiceRecord, DB, Settings } from './types';
import { api, unwrapHydra } from './lib/api';

// Helpers API
const vPath = (id: number | string) => `/vehicles/${id}`;
const rPath = (id: number | string) => `/service_records/${id}`;

// --- utils ---
const norm = (v: any) => (v === '' ? null : v);

// --- Mappers VEHICLE ---
function buildVehicleCreate(v: Partial<Vehicle>) {
    return {
        // défaut UNIQUEMENT à la création si undefined
        name: v.name === undefined ? 'Véhicule' : v.name,
        make: norm(v.make),
        model: norm(v.model),
        year: v.year ?? null,
        plate: norm(v.plate),
        vin: norm(v.vin),
        odometer: v.odometer ?? null,
    };
}

function buildVehiclePatch(v: Partial<Vehicle>) {
    // n’envoie que les props présentes ; aucun défaut imposé
    const body: any = {};
    if ('name' in v)      body.name = norm(v.name);
    if ('make' in v)      body.make = norm(v.make);
    if ('model' in v)     body.model = norm(v.model);
    if ('year' in v)      body.year = v.year ?? null;
    if ('plate' in v)     body.plate = norm(v.plate);
    if ('vin' in v)       body.vin = norm(v.vin);
    if ('odometer' in v)  body.odometer = v.odometer ?? null;
    return body;
}

// --- Mappers RECORD (inchangé) ---
function toApiRecord(vehicleId: number | string, r: Partial<ServiceRecord>) {
    const vehicleIri = `/api/vehicles/${vehicleId}`;
    return {
        vehicle: vehicleIri,
        type: r.type ?? 'Autre',
        customType: norm(r.customType),
        date: r.date ?? new Date().toISOString().slice(0, 10),
        mileage: r.mileage ?? 0,
        cost: r.cost ?? null,
        notes: norm(r.notes),
        nextDueMileage: r.nextDueMileage ?? null,
        nextDueDate: r.nextDueDate ?? null,
    };
}

// ------- Compat "local DB" (no-op) -------
export function loadDB(): DB {
    return { version: 1, vehicles: [], records: [], settings: { unit: 'km', currency: '€', theme: 'system' } };
}
export function saveDB(_: DB) {}

// --------------- VEHICLES ----------------
export async function listVehicles(): Promise<Vehicle[]> {
    const data = await api.get<any>(`/vehicles?order[updatedAt]=desc&order[name]=asc`);
    return unwrapHydra<Vehicle>(data);
}

export async function getVehicle(id: number | string): Promise<Vehicle> {
    return api.get<Vehicle>(vPath(id));
}

export async function createVehicle(partial: Partial<Vehicle>): Promise<Vehicle> {
    return api.post<Vehicle>('/vehicles', buildVehicleCreate(partial));
}

export async function upsertVehicle(_: DB, v: Vehicle): Promise<Vehicle> {
    return api.patch<Vehicle>(vPath((v as any).id), buildVehiclePatch(v));
}

export async function deleteVehicle(_: DB, id: number | string): Promise<void> {
    await api.delete(vPath(id));
}

// --------------- RECORDS -----------------
export async function listRecords(vehicleId: number | string): Promise<ServiceRecord[]> {
    const data = await api.get<any>(`/service_records?vehicle.id=${vehicleId}&order[date]=desc`);
    return unwrapHydra<ServiceRecord>(data);
}

export async function createRecord(vehicleId: number | string, partial: Partial<ServiceRecord>): Promise<ServiceRecord> {
    return api.post<ServiceRecord>('/service_records', toApiRecord(vehicleId, partial));
}

export async function upsertRecord(_: DB, r: ServiceRecord): Promise<ServiceRecord> {
    const vehId = (r as any).vehicleId ?? (r as any).vehicle?.id;
    const body = toApiRecord(vehId, r);
    return api.patch<ServiceRecord>(rPath((r as any).id), body);
}

export async function deleteRecord(_: DB, id: number | string): Promise<void> {
    await api.delete(rPath(id));
}

// --------------- SETTINGS ----------------
export function setSettings(db: DB, settings: Partial<Settings>): DB {
    return { ...db, settings: { ...db.settings, ...settings } };
}

// --------------- CSV (optionnel) ---------
export async function exportCSVForVehicle(vId: number | string): Promise<string> {
    const recs = await listRecords(vId);
    const rows = [['Type','Date','Kilométrage','Coût','Notes','Prochaine échéance (km)','Prochaine échéance (date)']];
    for (const r of recs) {
        rows.push([
            r.customType ? `${r.type} (${r.customType})` : r.type,
            (r as any).date?.slice(0,10) ?? '',
            String(r.mileage ?? ''),
            r.cost != null ? String(r.cost) : '',
            (r.notes ?? '').replace(/\n/g, ' '),
            r.nextDueMileage != null ? String(r.nextDueMileage) : '',
            (r as any).nextDueDate?.slice(0,10) ?? ''
        ]);
    }
    return rows.map(cols => cols.map(v => `"${String(v).replace(/"/g,'""')}"`).join(',')).join('\n');
}

// --- EXPORT / IMPORT pour compat UI ---

// Exporte un "snapshot" JSON façon ancienne DB locale
export async function exportJSON(): Promise<string> {
    const vehicles = await listVehicles();
    const records: ServiceRecord[] = [];
    for (const v of vehicles as any[]) {
        const recs = await listRecords(v.id);
        // normalise: ajoute vehicleId pour coller à l'ancien shape
        for (const r of recs as any[]) {
            const vehicleId = r.vehicle?.id ?? v.id ?? (r as any).vehicleId;
            records.push({ ...(r as any), vehicleId });
        }
    }
    const db: DB = {
        version: 1,
        vehicles: vehicles as any,
        records: records as any,
        settings: { unit: 'km', currency: '€', theme: 'system' },
    };
    return JSON.stringify(db, null, 2);
}

// Importe un JSON exporté (recrée les véhicules + interventions côté API)
export async function importJSON(json: string): Promise<void> {
    const parsed = JSON.parse(json) as DB;
    if (!parsed?.vehicles || !parsed?.records) throw new Error('Fichier invalide');
    
    // 1) recrée les véhicules et garde une table de correspondance d'ID
    const idMap = new Map<number | string, number | string>();
    for (const v of parsed.vehicles as any[]) {
        const created = await createVehicle({
            name: v.name, make: v.make, model: v.model, year: v.year,
            plate: v.plate, vin: v.vin, odometer: v.odometer,
        });
        idMap.set(v.id, (created as any).id);
    }
    
    // 2) recrée les enregistrements
    for (const r of parsed.records as any[]) {
        const vehId = idMap.get(r.vehicleId) ?? r.vehicleId ?? r.vehicle?.id;
        await createRecord(vehId, {
            type: r.type, customType: r.customType,
            date: r.date, mileage: r.mileage, cost: r.cost,
            notes: r.notes, nextDueMileage: r.nextDueMileage, nextDueDate: r.nextDueDate,
        });
    }
}