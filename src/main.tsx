import { StrictMode, useEffect, useMemo, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, NavLink, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import './styles.css'
import type { DB, Vehicle, ServiceRecord } from './types'
import {
    // lecture/écriture "DB" (no-op côté API, gardé pour les réglages)
    loadDB, saveDB, setSettings,
    // véhicules
    listVehicles, getVehicle, createVehicle, upsertVehicle, deleteVehicle,
    // interventions
    listRecords, createRecord, upsertRecord, deleteRecord,
    // export/import
    exportJSON, importJSON, exportCSVForVehicle
} from './storage'
import { formatDate, relativeDaysFromToday } from './utils'

/* ====================== HEADER ====================== */
function Header(){
    return (
        <header className="app">
            <div className="bar container">
                <div className="brand">🚗 CarLog</div>
                <nav className="row">
                    <NavLink to="/" className={({isActive})=> isActive ? 'active' : ''}>Véhicules</NavLink>
                    <NavLink to="/settings" className={({isActive})=> isActive ? 'active' : ''}>Réglages</NavLink>
                    <NavLink to="/io" className={({isActive})=> isActive ? 'active' : ''}>Import/Export</NavLink>
                </nav>
            </div>
        </header>
    )
}

/* ====================== APP ROOT ====================== */
function App(){
    const [db, setDb] = useState<DB>({
        version: 1,
        vehicles: [],
        records: [],
        settings: { unit: 'km', currency: '€', theme: 'system' }
    })
    
    // Charge tout depuis l'API (vehicles + records)
    const refreshAll = async () => {
        const vehicles = await listVehicles();
        
        // 1 GET /service_records?vehicle.id=… pour chaque véhicule
        const perVeh = await Promise.all((vehicles as any[]).map(v => listRecords(v.id)));
        const flat = perVeh.flat();
        
        // ➜ on normalise ET on déduplique par id (clé string pour être safe)
        const byId = new Map<string, any>();
        for (const r of flat as any[]) {
            const norm = { ...r, vehicleId: r.vehicle?.id ?? r.vehicleId };
            byId.set(String(norm.id), norm);
        }
        
        const uniqueRecords = Array.from(byId.values());
        
        setDb(prev => ({ ...prev, vehicles: vehicles as any, records: uniqueRecords as any }));
    };
    
    useEffect(() => { void refreshAll() }, [])
    
    function update(mutator: (copy: DB)=>void){
        setDb(prev => {
            const copy: DB = JSON.parse(JSON.stringify(prev))
            mutator(copy)
            saveDB(copy) // no-op côté API (gardé pour settings)
            return copy
        })
    }
    
    return (
        <BrowserRouter>
            <Header/>
            <main className="container" style={{paddingBottom: 80}}>
                <Routes>
                    <Route path="/" element={<VehiclesPage db={db} update={update} refreshAll={refreshAll} />}/>
                    <Route path="/vehicles/:id" element={<VehiclePage db={db} update={update} refreshAll={refreshAll} />}/>
                    <Route path="/settings" element={<SettingsPage db={db} update={update} />}/>
                    <Route path="/io" element={<IOPage db={db} update={update} refreshAll={refreshAll} />}/>
                    <Route path="*" element={<div>404</div>}/>
                </Routes>
            </main>
            <footer className="app">Fait avec ❤️.</footer>
        </BrowserRouter>
    )
}

/* ====================== LISTE VÉHICULES ====================== */
function VehiclesPage(
    { db, update, refreshAll }:
    { db: DB, update: (m:(c:DB)=>void)=>void, refreshAll: ()=>Promise<void> }
){
    const [q, setQ] = useState('')
    const list = useMemo(()=>{
        const text = q.trim().toLowerCase()
        return db.vehicles
            .slice()
            .sort((a,b)=> (a.updatedAt > b.updatedAt ? -1 : 1))
            .filter(v => !text || [v.name, v.make, v.model, v.plate, v.vin].filter(Boolean).some(x => x!.toLowerCase().includes(text)))
    }, [db.vehicles, q])
    
    const navigate = useNavigate()
    
    return (
        <div>
            <div className="field">
                <div className="label">Rechercher</div>
                <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Nom, marque, plaque, VIN..." />
            </div>
            
            <div className="list">
                {list.map(v => <VehicleCard key={v.id} v={v} records={db.records.filter(r => r.vehicleId === v.id)} />)}
                {list.length === 0 && <div className="muted">Aucun véhicule. Ajoute ton premier véhicule !</div>}
            </div>
            
            <button
                className="fab"
                onClick={async ()=>{
                    const v = await createVehicle({ name: 'Ma voiture' })
                    await refreshAll()
                    navigate(`/vehicles/${(v as any).id}`)
                }}
            >+ Véhicule</button>
        </div>
    )
}

function VehicleCard({ v, records }:{ v: Vehicle, records: ServiceRecord[] }){
    const last = records.slice().sort((a,b)=> (a.date > b.date ? -1 : 1))[0]
    return (
        <a href={`/vehicles/${v.id}`} className="card">
            <div className="row-between">
                <div style={{fontWeight:700}}>{v.name}</div>
                <div className="chip">{v.plate || v.vin ? (v.plate || v.vin) : (v.make ? v.make : 'Véhicule')}</div>
            </div>
            <div className="muted" style={{marginTop:4}}>
                {v.make || v.model ? <span>{[v.make, v.model, v.year].filter(Boolean).join(' • ')}</span> : <span>—</span>}
            </div>
            <div className="divider"></div>
            <div className="row-between muted">
                <div>Dernier entretien</div>
                <div>{last ? `${last.customType ? `${last.type} (${last.customType})` : last.type} • ${formatDate(last.date)}` : 'Jamais'}</div>
            </div>
        </a>
    )
}

/* ====================== PAGE VÉHICULE ====================== */
function VehiclePage(
    { db, update, refreshAll }:
    { db:DB, update:(m:(c:DB)=>void)=>void, refreshAll: ()=>Promise<void> }
){
    const navigate = useNavigate();
    const params = useParams();
    const pid = params.id!;
    
    // ⚠️ hooks toujours en haut
    const [form, setForm] = useState<Partial<Vehicle>>({});
    
    // on cherche le véhicule avec l'id route
    const vehicle = db.vehicles.find(v => String(v.id) === String(pid));
    
    // resync du formulaire quand on change de véhicule ou après refresh
    useEffect(() => {
        if (vehicle) setForm({ ...vehicle });
        else setForm({}); // évite l'état "sale" entre deux véhicules
    }, [vehicle?.id, vehicle?.updatedAt]);
    
    // PATCH au blur
    const patchField = async (patch: Partial<Vehicle>) => {
        if (!vehicle) return;
        await upsertVehicle(null as any, { id: vehicle.id, ...patch } as any);
        await refreshAll();
    };
    
    if (!vehicle) return <div>Véhicule introuvable.</div>;
    
    const records = db.records
        .filter(r => String(r.vehicleId) === String(vehicle.id))
        .sort((a,b)=> (a.date > b.date ? -1 : 1));
    
    return (
        <div className="list">
            <div className="card">
                <div className="row-between">
                    <div className="section-title">Informations</div>
                    <div className="actions">
                        <button
                            className="btn ghost"
                            onClick={async ()=>{
                                if (confirm('Supprimer ce véhicule et toutes ses interventions ?')){
                                    await deleteVehicle(null as any, vehicle.id);
                                    await refreshAll();
                                    navigate('/');
                                }
                            }}
                        >Supprimer</button>
                        
                        <button
                            className="btn"
                            onClick={async ()=>{
                                const csv = await exportCSVForVehicle(vehicle.id);
                                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
                                const a = document.createElement('a');
                                a.href = URL.createObjectURL(blob);
                                a.download = `carlog_${(vehicle.name ?? 'vehicule').replace(/\s+/g,'_')}.csv`;
                                a.click();
                                URL.revokeObjectURL(a.href);
                            }}
                        >Exporter CSV</button>
                    </div>
                </div>
                
                <div className="grid2">
                    {/* Nom */}
                    <div className="field">
                        <div className="label">Nom</div>
                        <input
                            value={form.name ?? ''}
                            onChange={e=> setForm(f => ({ ...f, name: e.target.value }))}
                            onBlur={()=> patchField({ name: (form.name ?? '') === '' ? null as any : form.name })}
                        />
                    </div>
                    
                    {/* Plaque */}
                    <div className="field">
                        <div className="label">Plaque</div>
                        <input
                            value={form.plate ?? ''}
                            onChange={e=> setForm(f => ({ ...f, plate: e.target.value }))}
                            onBlur={()=> patchField({ plate: (form.plate ?? '') === '' ? null as any : form.plate })}
                        />
                    </div>
                    
                    {/* Marque */}
                    <div className="field">
                        <div className="label">Marque</div>
                        <input
                            value={form.make ?? ''}
                            onChange={e=> setForm(f => ({ ...f, make: e.target.value }))}
                            onBlur={()=> patchField({ make: (form.make ?? '') === '' ? null as any : form.make })}
                        />
                    </div>
                    
                    {/* Modèle */}
                    <div className="field">
                        <div className="label">Modèle</div>
                        <input
                            value={form.model ?? ''}
                            onChange={e=> setForm(f => ({ ...f, model: e.target.value }))}
                            onBlur={()=> patchField({ model: (form.model ?? '') === '' ? null as any : form.model })}
                        />
                    </div>
                    
                    {/* Année */}
                    <div className="field">
                        <div className="label">Année</div>
                        <input
                            type="number"
                            value={form.year ?? ''}
                            onChange={e=>{
                                const val = e.target.value;
                                setForm(f => ({ ...f, year: val === '' ? null as any : Number(val) }));
                            }}
                            onBlur={()=> patchField({ year: (form.year as any) ?? null })}
                        />
                    </div>
                    
                    {/* VIN */}
                    <div className="field">
                        <div className="label">VIN</div>
                        <input
                            value={form.vin ?? ''}
                            onChange={e=> setForm(f => ({ ...f, vin: e.target.value }))}
                            onBlur={()=> patchField({ vin: (form.vin ?? '') === '' ? null as any : form.vin })}
                        />
                    </div>
                    
                    {/* Kilométrage actuel */}
                    <div className="field">
                        <div className="label">Kilométrage actuel</div>
                        <input
                            type="number"
                            value={form.odometer ?? ''}
                            onChange={e=>{
                                const val = e.target.value;
                                setForm(f => ({ ...f, odometer: val === '' ? null as any : Number(val) }));
                            }}
                            onBlur={()=> patchField({ odometer: (form.odometer as any) ?? null })}
                        />
                    </div>
                </div>
            </div>
            
            <div className="card">
                <div className="row-between">
                    <div className="section-title">Interventions</div>
                    <button
                        className="btn primary"
                        onClick={()=>{
                            const form = document.getElementById('record-form');
                            form?.scrollIntoView({ behavior:'smooth' });
                            // petit bonus : focus le premier champ
                            const first = form?.querySelector('select, input, textarea') as HTMLElement | null;
                            first?.focus();
                        }}
                    >+ Ajouter</button>
                </div>
                
                <RecordEditor vehicleId={String(vehicle.id)} db={db} update={update} refreshAll={refreshAll} />
                
                <div className="list" style={{marginTop: 12}}>
                    {records.map(rec => (
                        <RecordItem
                            key={ (rec as any)['@id'] ?? `${rec.id}-${rec.updatedAt ?? ''}` }
                            rec={rec}
                            onDelete={async ()=>{
                                if (confirm('Supprimer cette intervention ?')) {
                                    await deleteRecord(null as any, rec.id);
                                    await refreshAll();
                                }
                            }}
                            onDuplicate={async ()=>{
                                const { id, createdAt, updatedAt, ...rest } = rec as any;
                                await createRecord(vehicle.id, rest);
                                await refreshAll();
                            }}
                        />
                    ))}
                    {records.length === 0 && <div className="muted">Aucune intervention enregistrée.</div>}
                </div>
            </div>
        </div>
    );
}

/* ====================== EDITION INTERVENTION ====================== */
function RecordEditor(
    { vehicleId, db, update, refreshAll }:
    { vehicleId:string, db:DB, update:(m:(c:DB)=>void)=>void, refreshAll: ()=>Promise<void> }
){
    const [draft, setDraft] = useState<ServiceRecord>(()=> ({
        id: crypto.randomUUID(),
        vehicleId,
        type: 'Vidange',
        date: new Date().toISOString().slice(0,10),
        mileage: 0,
        createdAt: Date.now(),
        updatedAt: Date.now(),
    } as ServiceRecord));
    
    // Mutex anti multi-submit + état visuel
    const inFlight = useRef(false);
    const [saving, setSaving] = useState(false);
    
    async function save(e?: React.FormEvent) {
        if (e) e.preventDefault();
        if (inFlight.current) return;      // hard guard
        inFlight.current = true;
        setSaving(true);
        try {
            // DEBUG (optionnel) : console.log('POST /service_records', draft);
            await createRecord(vehicleId, draft);
            await refreshAll();
            // reset brouillon
            setDraft(prev => ({
                ...prev,
                id: crypto.randomUUID(),
                createdAt: Date.now(),
                updatedAt: Date.now(),
                mileage: 0,
                notes: '',
                cost: undefined
            }));
        } finally {
            setSaving(false);
            inFlight.current = false;
        }
    }
    
    return (
        <div id="record-form" className="card" style={{marginTop:12}}>
            <div className="section-title">Nouvelle intervention</div>
            
            {/* On passe par un <form> pour capter Enter ET empêcher tout submit implicite */}
            <form onSubmit={save}>
                <div className="grid2">
                    <div className="field">
                        <div className="label">Type</div>
                        <select
                            value={draft.type}
                            onChange={e=> setDraft(d => ({...d, type: e.target.value as any }))}
                        >
                            {['Vidange','Freins','Pneus','Contrôle technique','Filtre','Batterie','Courroie','Autre']
                                .map(t => <option key={t} value={t}>{t}</option>)}
                        </select>
                    </div>
                    
                    {draft.type === 'Autre' && (
                        <div className="field">
                            <div className="label">Type personnalisé</div>
                            <input
                                value={draft.customType ?? ''}
                                onChange={e=> setDraft(d => ({...d, customType: e.target.value }))}
                                placeholder="Ex: Boîte de vitesses"
                            />
                        </div>
                    )}
                    
                    <div className="field">
                        <div className="label">Date</div>
                        <input
                            type="date"
                            value={draft.date}
                            onChange={e=> setDraft(d => ({...d, date: e.target.value }))}
                        />
                    </div>
                    
                    <div className="field">
                        <div className="label">Kilométrage</div>
                        <input
                            type="number"
                            value={draft.mileage}
                            onChange={e=> setDraft(d => ({...d, mileage: Number(e.target.value||0) }))}
                        />
                    </div>
                    
                    <div className="field">
                        <div className="label">Coût</div>
                        <input
                            type="number"
                            value={draft.cost ?? ''}
                            onChange={e=> setDraft(d => ({...d, cost: e.target.value ? Number(e.target.value) : undefined }))}
                            placeholder="€"
                        />
                    </div>
                    
                    <div className="field">
                        <div className="label">Notes</div>
                        <textarea
                            rows={3}
                            value={draft.notes ?? ''}
                            onChange={e=> setDraft(d => ({...d, notes: e.target.value }))}
                            placeholder="Référence filtre, huile 5W30, garage, etc."
                        />
                    </div>
                </div>
                
                <div className="row actions">
                    <button className="btn" type="button" onClick={()=>{
                        const mileage = (draft.mileage || 0)
                        setDraft(d => ({...d, nextDueMileage: mileage ? mileage + 15000 : undefined }))
                    }}>+15 000 km</button>
                    
                    <button className="btn" type="button" onClick={()=>{
                        const dt = new Date(draft.date + 'T00:00:00')
                        dt.setMonth(dt.getMonth()+12)
                        setDraft(d => ({...d, nextDueDate: dt.toISOString().slice(0,10)}))
                    }}>+12 mois</button>
                    
                    <button className="btn primary" type="submit" disabled={saving}>
                        {saving ? 'Enregistrement…' : 'Enregistrer'}
                    </button>
                </div>
            </form>
        </div>
    );
}

/* ====================== ITEM INTERVENTION ====================== */
function RecordItem({ rec, onDelete, onDuplicate }:{ rec: ServiceRecord, onDelete: ()=>void, onDuplicate: ()=>void }){
    const due = (()=>{
        const parts:string[] = []
        if (rec.nextDueMileage != null) parts.push(`Prochain: ${rec.nextDueMileage.toLocaleString()} km`)
        if (rec.nextDueDate) {
            const rel = relativeDaysFromToday(rec.nextDueDate)
            const hint = rel==null ? '' : (rel<0 ? ` (${Math.abs(rel)} j de retard)` : ` (dans ${rel} j)`)
            parts.push(`Échéance: ${formatDate(rec.nextDueDate)}${hint}`)
        }
        return parts.join(' • ')
    })()
    
    return (
        <div className="card">
            <div className="row-between">
                <div style={{fontWeight:700}}>{rec.customType ? `${rec.type} (${rec.customType})` : rec.type}</div>
                <div className="muted">{formatDate(rec.date)}</div>
            </div>
            <div className="row-between" style={{marginTop:6}}>
                <div className="muted">{rec.mileage ? `${rec.mileage.toLocaleString()} km` : '—'}</div>
                <div className="muted">{rec.cost != null ? `${rec.cost.toLocaleString()} €` : ''}</div>
            </div>
            {due && <div className="muted" style={{marginTop:6}}>{due}</div>}
            {rec.notes && <div style={{marginTop:6}}>{rec.notes}</div>}
            <div className="actions" style={{marginTop:10}}>
                <button className="btn" onClick={onDuplicate}>Dupliquer</button>
                <button className="btn danger" onClick={onDelete}>Supprimer</button>
            </div>
        </div>
    )
}

/* ====================== SETTINGS ====================== */
function SettingsPage({ db, update }:{ db:DB, update:(m:(c:DB)=>void)=>void }){
    const s = db.settings
    return (
        <div className="card">
            <div className="section-title">Réglages</div>
            <div className="grid2">
                <div className="field"><div className="label">Unité distance</div>
                    <select value={s.unit} onChange={e=> update(db => { db.settings.unit = e.target.value as any })}>
                        <option value="km">Kilomètres</option>
                        <option value="mi">Miles</option>
                    </select>
                </div>
                <div className="field"><div className="label">Devise</div>
                    <select value={s.currency} onChange={e=> update(db => { db.settings.currency = e.target.value as any })}>
                        <option value="€">€ Euro</option>
                        <option value="$">$ Dollar</option>
                        <option value="£">£ Livre</option>
                    </select>
                </div>
                <div className="field"><div className="label">Thème</div>
                    <select value={s.theme} onChange={e=> update(db => { db.settings.theme = e.target.value as any; document.documentElement.dataset.theme = db.settings.theme })}>
                        <option value="system">Système</option>
                        <option value="light">Clair</option>
                        <option value="dark">Sombre</option>
                    </select>
                </div>
            </div>
        </div>
    )
}

/* ====================== IMPORT / EXPORT ====================== */
function IOPage(
    { db, update, refreshAll }:
    { db:DB, update:(m:(c:DB)=>void)=>void, refreshAll: ()=>Promise<void> }
){
    return (
        <div className="card">
            <div className="section-title">Import / Export</div>
            <div className="actions">
                <button
                    className="btn"
                    onClick={async ()=>{
                        const json = await exportJSON()
                        const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
                        const a = document.createElement('a')
                        a.href = URL.createObjectURL(blob)
                        a.download = 'carlog_backup.json'
                        a.click()
                        URL.revokeObjectURL(a.href)
                    }}
                >Exporter JSON</button>
                
                <label className="btn ghost">
                    Importer JSON
                    <input
                        type="file"
                        accept="application/json"
                        style={{display:'none'}}
                        onChange={e=>{
                            const file = e.target.files?.[0]
                            if (!file) return
                            file.text().then(async txt => {
                                try {
                                    await importJSON(txt)
                                    await refreshAll()
                                    alert('Import réussi ✅')
                                } catch (e:any) {
                                    alert('Import invalide: ' + e.message)
                                }
                            })
                        }}
                    />
                </label>
            </div>
            <div className="muted" style={{marginTop:8}}>
                Astuce : exporte régulièrement ton JSON et garde une sauvegarde ailleurs.
            </div>
        </div>
    )
}

/* ====================== BOOTSTRAP ====================== */
createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <App/>
    </StrictMode>
)