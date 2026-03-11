import { StrictMode, useEffect, useMemo, useState, useRef, useCallback } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, NavLink, Route, Routes, useNavigate, useParams, Navigate } from 'react-router-dom'
import './styles.css'
import { AuthProvider, useAuth } from './lib/AuthContext'
import { UnauthorizedError } from './lib/api'
import type { DB, Vehicle, ServiceRecord } from './types'
import {
    loadDB, saveDB, setSettings,
    listVehicles, getVehicle, createVehicle, upsertVehicle, deleteVehicle,
    listRecords, createRecord, upsertRecord, deleteRecord,
    exportJSON, importJSON, exportCSVForVehicle
} from './storage'
import { formatDate, relativeDaysFromToday } from './utils'

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

/* ====================== HEADER ====================== */
function Header(){
    const { isAuthenticated, email, logout } = useAuth();
    return (
        <header className="app">
            <div className="bar container">
                <div className="brand">🚗 CarLog</div>
                <nav className="row">
                    <NavLink to="/" className={({isActive})=> isActive ? 'active' : ''}>Véhicules</NavLink>
                    <NavLink to="/settings" className={({isActive})=> isActive ? 'active' : ''}>Réglages</NavLink>
                    <NavLink to="/io" className={({isActive})=> isActive ? 'active' : ''}>Import/Export</NavLink>
                    {isAuthenticated ? (
                        <>
                            {email && <span className="muted" style={{ fontSize: '0.8em', marginLeft: 8 }}>{email}</span>}
                            <button className="btn ghost" onClick={logout} style={{ marginLeft: 8 }}>Déconnexion</button>
                        </>
                    ) : (
                        <>
                            <NavLink to="/login" className={({isActive})=> isActive ? 'active' : ''}>Connexion</NavLink>
                            <NavLink to="/register" className={({isActive})=> isActive ? 'active' : ''}>Inscription</NavLink>
                        </>
                    )}
                </nav>
            </div>
        </header>
    )
}

/* ====================== PAGE CONNEXION ====================== */
function LoginPage() {
    const { login, isAuthenticated } = useAuth();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();

    if (isAuthenticated) return <Navigate to="/" />;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setLoading(true);
        try {
            const res = await fetch(`${API_BASE}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password }),
            });
            if (!res.ok) {
                setError('Email ou mot de passe incorrect.');
                return;
            }
            const data = await res.json();
            login(data.token);
            navigate('/');
        } catch {
            setError('Impossible de contacter le serveur.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="card" style={{ maxWidth: 420, margin: '40px auto' }}>
            <div className="section-title">Connexion</div>
            <form onSubmit={handleSubmit} className="list">
                <div className="field">
                    <div className="label">Email</div>
                    <input
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        required
                    />
                </div>
                <div className="field">
                    <div className="label">Mot de passe</div>
                    <input
                        type="password"
                        autoComplete="current-password"
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        required
                    />
                </div>
                {error && <div style={{ color: 'var(--danger, red)' }}>{error}</div>}
                <button type="submit" className="btn primary" disabled={loading}>
                    {loading ? 'Connexion…' : 'Se connecter'}
                </button>
                <div className="muted" style={{ textAlign: 'center', marginTop: 8 }}>
                    Pas encore de compte ? <a href="/register">S'inscrire</a>
                </div>
            </form>
        </div>
    );
}

/* ====================== PAGE INSCRIPTION ====================== */
function RegisterPage() {
    const { login, isAuthenticated } = useAuth();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [displayName, setDisplayName] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();

    if (isAuthenticated) return <Navigate to="/" />;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (password !== confirm) {
            setError('Les mots de passe ne correspondent pas.');
            return;
        }
        if (password.length < 6) {
            setError('Le mot de passe doit contenir au moins 6 caractères.');
            return;
        }

        setLoading(true);
        try {
            // 1. Créer le compte
            const regRes = await fetch(`${API_BASE}/auth/register`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password, displayName: displayName || undefined }),
            });
            if (!regRes.ok) {
                const body = await regRes.json().catch(() => ({}));
                setError(body.error ?? 'Erreur lors de la création du compte.');
                return;
            }

            // 2. Connexion automatique après inscription
            const loginRes = await fetch(`${API_BASE}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password }),
            });
            if (!loginRes.ok) {
                navigate('/login');
                return;
            }
            const data = await loginRes.json();
            login(data.token);
            navigate('/');
        } catch {
            setError('Impossible de contacter le serveur.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="card" style={{ maxWidth: 420, margin: '40px auto' }}>
            <div className="section-title">Créer un compte</div>
            <form onSubmit={handleSubmit} className="list">
                <div className="field">
                    <div className="label">Email</div>
                    <input
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        required
                    />
                </div>
                <div className="field">
                    <div className="label">Prénom / Pseudo (optionnel)</div>
                    <input
                        value={displayName}
                        onChange={e => setDisplayName(e.target.value)}
                        placeholder="Ex: Luc"
                    />
                </div>
                <div className="field">
                    <div className="label">Mot de passe</div>
                    <input
                        type="password"
                        autoComplete="new-password"
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        required
                    />
                </div>
                <div className="field">
                    <div className="label">Confirmer le mot de passe</div>
                    <input
                        type="password"
                        autoComplete="new-password"
                        value={confirm}
                        onChange={e => setConfirm(e.target.value)}
                        required
                    />
                </div>
                {error && <div style={{ color: 'var(--danger, red)' }}>{error}</div>}
                <button type="submit" className="btn primary" disabled={loading}>
                    {loading ? 'Création…' : 'Créer mon compte'}
                </button>
                <div className="muted" style={{ textAlign: 'center', marginTop: 8 }}>
                    Déjà un compte ? <a href="/login">Se connecter</a>
                </div>
            </form>
        </div>
    );
}

/* ====================== APP ROOT ====================== */
function App(){
    return (
        <AuthProvider>
            <BrowserRouter>
                <AppContent />
            </BrowserRouter>
        </AuthProvider>
    )
}

/**
 * AppContent est à l'intérieur de AuthProvider ET BrowserRouter,
 * ce qui lui donne accès à useAuth() et useNavigate().
 * Permet de conditionner le refresh sur isAuthenticated et de gérer les 401.
 */
function AppContent(){
    const { isAuthenticated, logout } = useAuth();
    const navigate = useNavigate();

    const [db, setDb] = useState<DB>({
        version: 1,
        vehicles: [],
        records: [],
        settings: { unit: 'km', currency: '€', theme: 'system' }
    })

    const refreshAll = useCallback(async () => {
        const vehicles = await listVehicles();

        const perVeh = await Promise.all((vehicles as any[]).map(v => listRecords(v.id)));
        const flat = perVeh.flat();

        const byId = new Map<string, any>();
        for (const r of flat as any[]) {
            const norm = { ...r, vehicleId: r.vehicle?.id ?? r.vehicleId };
            byId.set(String(norm.id), norm);
        }
        const uniqueRecords = Array.from(byId.values());

        setDb(prev => ({ ...prev, vehicles: vehicles as any, records: uniqueRecords as any }));
    }, []);

    // Charge les données uniquement quand authentifié ; gère l'expiration du token (401)
    useEffect(() => {
        if (!isAuthenticated) return;

        void refreshAll().catch(err => {
            if (err instanceof UnauthorizedError) {
                logout();
                navigate('/login');
            }
        });
    }, [isAuthenticated]);

    function update(mutator: (copy: DB)=>void){
        setDb(prev => {
            const copy: DB = JSON.parse(JSON.stringify(prev))
            mutator(copy)
            saveDB(copy)
            return copy
        })
    }

    return (
        <>
            <Header/>
            <main className="container" style={{paddingBottom: 80}}>
                <Routes>
                    <Route path="/" element={<VehiclesPage db={db} update={update} refreshAll={refreshAll} />}/>
                    <Route path="/vehicles/:id" element={<VehiclePage db={db} update={update} refreshAll={refreshAll} />}/>
                    <Route path="/settings" element={<SettingsPage db={db} update={update} />}/>
                    <Route path="/io" element={<IOPage db={db} update={update} refreshAll={refreshAll} />}/>
                    <Route path="/login" element={<LoginPage />}/>
                    <Route path="/register" element={<RegisterPage />}/>
                    <Route path="*" element={<div>404</div>}/>
                </Routes>
            </main>
            <footer className="app">Fait avec ❤️.</footer>
        </>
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
    const { isAuthenticated } = useAuth()

    if (!isAuthenticated) {
        return (
            <div className="card" style={{ textAlign: 'center', padding: '40px 20px' }}>
                <div className="section-title">Bienvenue sur CarLog 🚗</div>
                <div className="muted" style={{ marginTop: 12 }}>
                    Connectez-vous pour accéder à vos véhicules.
                </div>
                <div className="actions" style={{ justifyContent: 'center', marginTop: 20 }}>
                    <a href="/login" className="btn primary">Se connecter</a>
                    <a href="/register" className="btn">Créer un compte</a>
                </div>
            </div>
        );
    }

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
    const { isAuthenticated } = useAuth();

    const [form, setForm] = useState<Partial<Vehicle>>({});

    const vehicle = db.vehicles.find(v => String(v.id) === String(pid));

    useEffect(() => {
        if (vehicle) setForm({ ...vehicle });
        else setForm({});
    }, [vehicle?.id, vehicle?.updatedAt]);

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
                        {isAuthenticated && (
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
                        )}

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
                    <div className="field">
                        <div className="label">Nom</div>
                        <input
                            readOnly={!isAuthenticated}
                            value={form.name ?? ''}
                            onChange={e=> setForm(f => ({ ...f, name: e.target.value }))}
                            onBlur={()=> patchField({ name: (form.name ?? '') === '' ? null as any : form.name })}
                        />
                    </div>

                    <div className="field">
                        <div className="label">Plaque</div>
                        <input
                            readOnly={!isAuthenticated}
                            value={form.plate ?? ''}
                            onChange={e=> setForm(f => ({ ...f, plate: e.target.value }))}
                            onBlur={()=> patchField({ plate: (form.plate ?? '') === '' ? null as any : form.plate })}
                        />
                    </div>

                    <div className="field">
                        <div className="label">Marque</div>
                        <input
                            readOnly={!isAuthenticated}
                            value={form.make ?? ''}
                            onChange={e=> setForm(f => ({ ...f, make: e.target.value }))}
                            onBlur={()=> patchField({ make: (form.make ?? '') === '' ? null as any : form.make })}
                        />
                    </div>

                    <div className="field">
                        <div className="label">Modèle</div>
                        <input
                            readOnly={!isAuthenticated}
                            value={form.model ?? ''}
                            onChange={e=> setForm(f => ({ ...f, model: e.target.value }))}
                            onBlur={()=> patchField({ model: (form.model ?? '') === '' ? null as any : form.model })}
                        />
                    </div>

                    <div className="field">
                        <div className="label">Année</div>
                        <input
                            readOnly={!isAuthenticated}
                            type="number"
                            value={form.year ?? ''}
                            onChange={e=>{
                                const val = e.target.value;
                                setForm(f => ({ ...f, year: val === '' ? null as any : Number(val) }));
                            }}
                            onBlur={()=> patchField({ year: (form.year as any) ?? null })}
                        />
                    </div>

                    <div className="field">
                        <div className="label">VIN</div>
                        <input
                            readOnly={!isAuthenticated}
                            value={form.vin ?? ''}
                            onChange={e=> setForm(f => ({ ...f, vin: e.target.value }))}
                            onBlur={()=> patchField({ vin: (form.vin ?? '') === '' ? null as any : form.vin })}
                        />
                    </div>

                    <div className="field">
                        <div className="label">Kilométrage actuel</div>
                        <input
                            readOnly={!isAuthenticated}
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
                    {isAuthenticated && (
                        <button
                            className="btn primary"
                            onClick={()=>{
                                const form = document.getElementById('record-form');
                                form?.scrollIntoView({ behavior:'smooth' });
                                const first = form?.querySelector('select, input, textarea') as HTMLElement | null;
                                first?.focus();
                            }}
                        >+ Ajouter</button>
                    )}
                </div>

                {isAuthenticated && <RecordEditor vehicleId={String(vehicle.id)} db={db} update={update} refreshAll={refreshAll} />}

                <div className="list" style={{marginTop: 12}}>
                    {records.map(rec => (
                        <RecordItem
                            key={ (rec as any)['@id'] ?? `${rec.id}-${rec.updatedAt ?? ''}` }
                            rec={rec}
                            onDelete={async ()=>{
                                if (!isAuthenticated) return;
                                if (confirm('Supprimer cette intervention ?')) {
                                    await deleteRecord(null as any, rec.id);
                                    await refreshAll();
                                }
                            }}
                            onDuplicate={async ()=>{
                                if (!isAuthenticated) return;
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

    const inFlight = useRef(false);
    const [saving, setSaving] = useState(false);

    async function save(e?: React.FormEvent) {
        if (e) e.preventDefault();
        if (inFlight.current) return;
        inFlight.current = true;
        setSaving(true);
        try {
            await createRecord(vehicleId, draft);
            await refreshAll();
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
    const { isAuthenticated } = useAuth();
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
            {isAuthenticated && (
                <div className="actions" style={{marginTop:10}}>
                    <button className="btn" onClick={onDuplicate}>Dupliquer</button>
                    <button className="btn danger" onClick={onDelete}>Supprimer</button>
                </div>
            )}
        </div>
    )
}

/* ====================== SETTINGS ====================== */
function SettingsPage({ db, update }:{ db:DB, update:(m:(c:DB)=>void)=>void }){
    const { isAuthenticated } = useAuth();
    const s = db.settings
    return (
        <div className="card">
            <div className="section-title">Réglages</div>
            <div className="grid2">
                <div className="field"><div className="label">Unité distance</div>
                    <select
                        disabled={!isAuthenticated}
                        value={s.unit}
                        onChange={e=> update(db => { db.settings.unit = e.target.value as any })}
                    >
                        <option value="km">Kilomètres</option>
                        <option value="mi">Miles</option>
                    </select>
                </div>
                <div className="field"><div className="label">Devise</div>
                    <select
                        disabled={!isAuthenticated}
                        value={s.currency}
                        onChange={e=> update(db => { db.settings.currency = e.target.value as any })}
                    >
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
            {!isAuthenticated && (
                <div className="muted" style={{marginTop: 10}}>
                    Connectez-vous pour modifier les unités et la devise.
                </div>
            )}
        </div>
    )
}

/* ====================== IMPORT / EXPORT ====================== */
function IOPage(
    { db, update, refreshAll }:
    { db:DB, update:(m:(c:DB)=>void)=>void, refreshAll: ()=>Promise<void> }
){
    const { isAuthenticated } = useAuth();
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

                {isAuthenticated && (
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
                )}
            </div>
            <div className="muted" style={{marginTop:8}}>
                {isAuthenticated
                    ? "Astuce : exporte régulièrement ton JSON et garde une sauvegarde ailleurs."
                    : "Connectez-vous pour pouvoir importer des données."
                }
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
