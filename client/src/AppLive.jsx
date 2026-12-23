import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity, AlertTriangle, ArrowDownRight, ArrowUpRight, Bell, Box, Check, ChevronDown,
  CircleHelp, GitBranch, LayoutDashboard, Pencil, Plus, RefreshCw, Search, Settings2,
  ShieldCheck, Sparkles, Terminal, Trash2, X,
} from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis } from 'recharts'
import packageJson from '../package.json'
import { apiClient, apiErrorMessage } from './services/api'
import './shiplog.css'

const emptyDashboard = {
  metrics: { serviceCount: 0, deployments: 0, successful: 0, failureRate: 0, incidentsOpen: 0 },
  services: [], deployments: [], incidents: [], activities: [], history: [], riskAssessments: [], rollbackRecommendations: [],
}
const resourceFor = (page) => ({ Services: 'services', Deployments: 'deployments', Incidents: 'incidents', Activity: 'activities' })[page]
const idOf = (value) => value?._id || value || ''
const ago = (date) => {
  if (!date) return '—'
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 60000))
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`
  return `${Math.floor(minutes / 1440)}d ago`
}
const entityLabel = (page) => ({ Services: 'service', Deployments: 'deployment', Incidents: 'incident' })[page]
const APP_VERSION = packageJson.version
const readPreferences = () => {
  try {
    const saved = JSON.parse(localStorage.getItem('shiplog.preferences') || '{}')
    return { workspace: 'Shiplog Demo', defaultEnvironment: 'production', ...saved, theme: ['light', 'light-contrast'].includes(saved.theme) ? saved.theme : 'light' }
  }
  catch { return { workspace: 'Shiplog Demo', defaultEnvironment: 'production', theme: 'light' } }
}

export default function AppLive() {
  const [page, setPage] = useState('Overview')
  const [dashboard, setDashboard] = useState(emptyDashboard)
  const [rows, setRows] = useState([])
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 })
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [modal, setModal] = useState('')
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState({})
  const [notice, setNotice] = useState('')
  const [similar, setSimilar] = useState({})
  const [saving, setSaving] = useState(false)
  const [preferences, setPreferences] = useState(readPreferences)
  const [health, setHealth] = useState(null)
  const [pendingDelete, setPendingDelete] = useState(null)

  const load = useCallback(async () => {
    try {
      if (page === 'Settings') {
        const status = await apiClient.health()
        setHealth(status)
        setConnected(status.success)
        setError('')
        return
      }
      const overviewRequest = apiClient.overview({ days: 30 })
      if (page === 'Overview') {
        const response = await overviewRequest
        setError('')
        setDashboard(response.data)
        setConnected(true)
      } else {
        const resource = resourceFor(page)
        const [response, overview] = await Promise.all([
          page === 'Activity'
            ? apiClient.activities({ page: pagination.page, limit: 20 })
            : apiClient.list(resource, { page: pagination.page, limit: 20, search: search || undefined, status: filter || undefined }),
          overviewRequest,
        ])
        setError('')
        setDashboard(overview.data)
        setRows(response.data)
        setPagination(response.pagination || { page: 1, pages: 1, total: response.data.length })
        setConnected(true)
      }
    } catch (requestError) {
      if (page === 'Settings') setHealth(null)
      setConnected(false)
      setError(apiErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }, [filter, page, pagination.page, search])

  // load performs only asynchronous API work before applying response state.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load() }, [load, reloadKey])

  const toast = (message) => {
    setNotice(message)
    window.setTimeout(() => setNotice(''), 2600)
  }
  const refresh = () => { setLoading(true); setReloadKey((value) => value + 1) }
  const retry = () => { setLoading(true); void load() }
  const nav = [
    { name: 'Overview', icon: LayoutDashboard }, { name: 'Services', icon: Terminal },
    { name: 'Deployments', icon: Box }, { name: 'Incidents', icon: AlertTriangle }, { name: 'Activity', icon: Activity },
    { name: 'Settings', icon: Settings2 },
  ]
  const metrics = dashboard.metrics
  const deploymentSuccess = metrics.finishedDeployments ? Math.round(metrics.successful / metrics.finishedDeployments * 100) : 0
  const serviceDown = dashboard.services.some((service) => service.status === 'down')
  const systemStatus = !connected ? 'Connection unavailable' : serviceDown ? 'Service disruption' : metrics.incidentsOpen ? 'Attention required' : 'Systems operational'
  const topRisk = useMemo(() => dashboard.riskAssessments.reduce((best, risk) => !best || risk.score > best.score ? risk : best, null), [dashboard.riskAssessments])
  const visible = page === 'Overview' ? [] : rows

  function startCreate(kind) {
    setEditing(null)
    const defaults = kind === 'Service'
      ? { environment: 'production', status: 'operational' }
      : kind === 'Deployment'
        ? { environment: preferences.defaultEnvironment, status: 'success', service: idOf(dashboard.services[0]) }
        : { severity: 'medium', status: 'open', errorCategory: 'application', service: idOf(dashboard.services[0]) }
    setForm(defaults)
    setModal(kind)
  }

  function updatePreference(key, value) {
    setPreferences((current) => {
      const next = { ...current, [key]: value }
      localStorage.setItem('shiplog.preferences', JSON.stringify(next))
      return next
    })
  }

  function startEdit(kind, record) {
    setEditing(record)
    setForm({ ...record, service: idOf(record.service), deployment: idOf(record.deployment) || null })
    setModal(kind)
  }

  async function submit(event) {
    event.preventDefault()
    const requiredFields = modal === 'Service' ? ['name'] : modal === 'Deployment' ? ['service', 'version'] : ['service', 'title', 'description']
    if (requiredFields.some((key) => !String(form[key] || '').trim())) {
      setError(`Please complete the required ${requiredFields.join(', ')} fields.`)
      return
    }
    const resource = modal.toLowerCase() + 's'
    try {
      setSaving(true)
      if (editing) await apiClient.update(resource, editing._id, form)
      else await apiClient.create(resource, form)
      setModal('')
      toast(`${modal} ${editing ? 'updated' : 'created'} in MongoDB`)
      refresh()
    } catch (requestError) {
      setError(apiErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  async function removeRecord(kind, record) {
    setPendingDelete({ kind, record })
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    const { kind, record } = pendingDelete
    try {
      setSaving(true)
      await apiClient.remove(`${kind.toLowerCase()}s`, record._id)
      setPendingDelete(null)
      toast(`${kind} deleted`)
      refresh()
    } catch (requestError) {
      setError(apiErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  async function resolveIncident(incident) {
    const resolving = incident.status !== 'resolved'
    try {
      await apiClient.update('incidents', incident._id, {
        status: resolving ? 'resolved' : 'open',
        resolution: resolving ? (incident.resolution || 'Resolved by the on-call team.') : '',
      })
      toast(resolving ? 'Incident resolved and saved' : 'Incident reopened')
      refresh()
    } catch (requestError) {
      setError(apiErrorMessage(requestError))
    }
  }

  async function showSimilar(incident) {
    try {
      const response = await apiClient.similarIncidents(incident._id)
      setSimilar((current) => ({ ...current, [incident._id]: response.data }))
    } catch (requestError) {
      setError(apiErrorMessage(requestError))
    }
  }

  const createKind = page === 'Services' ? 'Service' : page === 'Incidents' ? 'Incident' : 'Deployment'
  const createLabel = `New ${entityLabel(page) || 'deployment'}`

  return <div className="app-shell" data-theme={preferences.theme}>
    <aside className="sidebar">
      <a className="brand" href="#overview" onClick={(event) => { event.preventDefault(); setLoading(true); setPage('Overview'); setPagination((current) => ({ ...current, page: 1 })) }}><span className="brand-mark"><GitBranch size={18} strokeWidth={2.4} /></span><span>shiplog<span className="brand-dot">.</span><small>RELEASE OPERATIONS</small></span></a>
      <div className="workspace-switch"><div className="workspace-avatar">S</div><div className="workspace-label"><b>{preferences.workspace}</b><small>Demo workspace</small></div><ChevronDown size={15} /></div>
      <div className="side-label">WORKSPACE</div>
      <nav>{nav.map(({ name, icon: Icon }) => <button key={name} className={`nav-item ${page === name ? 'active' : ''}`} onClick={() => { setLoading(true); setPage(name); setPagination((current) => ({ ...current, page: 1 })); setSearch(''); setFilter('') }}><Icon size={17} strokeWidth={1.8} /><span>{name}</span>{name === 'Incidents' && dashboard.metrics.incidentsOpen > 0 && <small>{dashboard.metrics.incidentsOpen}</small>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="upgrade-card"><div className="upgrade-icon"><Sparkles size={16} /></div><b>Safer releases</b><p>Risk scores explain recent failures and unresolved incidents.</p><button onClick={() => { setPage('Overview'); toast('Risk explanations are in the release confidence panel') }}>View risk signals <ArrowUpRight size={13} /></button></div><div className="user-profile"><div className="user-avatar">DU</div><span><b>Demo User</b><small>Demo workspace identity</small></span></div></div>
    </aside>
    <main className="main-area">
      <header className="topbar"><div className="breadcrumb"><span>{preferences.workspace}</span><span className="slash">/</span><b>{page}</b></div><div className="top-actions"><span className={`connection-pill ${connected ? 'live' : ''}`}><i />{connected ? 'API + database connected' : 'Connection unavailable'}</span><button className="icon-button" aria-label="Refresh API data" title="Refresh API data" onClick={refresh}><RefreshCw size={15} /></button><button className="icon-button notification" aria-label="Incidents" onClick={() => { setLoading(true); setPage('Incidents') }}><Bell size={17} /></button><div className="top-avatar">DU</div></div></header>
      <div className="content">
        {error && <div className="error-banner" role="alert"><AlertTriangle size={16} /><span>{error}</span><button className="secondary-button" onClick={retry}>Retry</button><button className="icon-button" aria-label="Dismiss error" onClick={() => setError('')}><X size={15} /></button></div>}
        {page === 'Settings' ? <>
          <section className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> DEMONSTRATION ENVIRONMENT</div><h1>Settings</h1><p>Workspace preferences and connection diagnostics for this single-user demo.</p></div><button className="secondary-button" onClick={refresh}><CircleHelp size={15} /> Check connections</button></section>
          <div className="settings-grid"><section className="panel settings-card"><h2>Workspace preferences</h2><p>These preferences are saved in this browser and affect the current demo experience.</p><label className="settings-field"><span>Workspace name</span><input maxLength="60" value={preferences.workspace} onChange={(event) => updatePreference('workspace', event.target.value || 'Shiplog Demo')} /></label><label className="settings-field"><span>Default deployment environment</span><select value={preferences.defaultEnvironment} onChange={(event) => updatePreference('defaultEnvironment', event.target.value)}>{['production', 'staging', 'development'].map((environment) => <option key={environment} value={environment}>{environment}</option>)}</select></label><label className="settings-field"><span>Theme preference</span><select value={preferences.theme} onChange={(event) => updatePreference('theme', event.target.value)}><option value="light">Light</option><option value="light-contrast">Light · high contrast</option></select></label><div className="settings-note">The environment preference is used to preselect new deployments. Theme and workspace name apply immediately.</div></section>
            <section className="panel settings-card"><h2>Connection status</h2><p>Live status returned by the backend health endpoint.</p><div className="settings-status"><span>Express API</span><b className={health?.success ? 'health-good' : 'health-bad'}>{health?.success ? 'Available' : loading ? 'Checking…' : 'Unavailable'}</b></div><div className="settings-status"><span>MongoDB</span><b className={health?.database === 'connected' ? 'health-good' : 'health-bad'}>{health?.database || 'Not checked'}</b></div><div className="settings-status"><span>Health message</span><b>{health?.message || 'Use Check connections to query /api/health.'}</b></div><div className="settings-status"><span>Application version</span><b>v{APP_VERSION}</b></div></section>
            <section className="panel settings-card"><h2>Demo identity</h2><p>Shiplog is intentionally accessible without sign-in for this assessment experience.</p><div className="about-mark"><div className="brand-mark"><GitBranch size={19} /></div><div><b>Shiplog Demo</b><div className="settings-subtitle">Releases, Failures &amp; Fixes</div></div></div><div className="settings-status"><span>Current identity</span><b>Demo User</b></div><div className="settings-note">No authentication, user management or role-based access control is configured or implied.</div></section>
            <section className="panel settings-card"><h2>About Shiplog</h2><p>A release and incident operations workspace for service health, deployment history, explainable risk, and recovery recommendations.</p><div className="settings-status"><span>Data source</span><b>Express + MongoDB</b></div><div className="settings-status"><span>Rollback behavior</span><b>Recommendation only</b></div></section>
          </div>
        </> : page === 'Overview' ? <>
          <section className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> RELEASE OPERATIONS</div><h1>Release operations</h1><p>Production signals across your services, releases and incidents.</p></div><div className="overview-actions"><span className={`overview-health ${connected && !serviceDown && !metrics.incidentsOpen ? 'is-live' : connected ? 'is-attention' : ''}`}><i />{systemStatus}</span><span className="env-tag">{preferences.defaultEnvironment}</span><button className="primary-button" onClick={() => startCreate('Deployment')}><Plus size={16} /> New deployment</button></div></section>
          {loading ? <LoadingState /> : !error && <>
            <section className="metric-grid">
              <Metric label="Services" value={metrics.serviceCount} icon={Box} tone="mint" foot="Persisted service records" />
              <Metric label="Release success rate" value={`${deploymentSuccess}%`} icon={ShieldCheck} tone="violet" foot={`${metrics.successful} successful of ${metrics.deployments} deployments`} />
              <Metric label="Deployments" value={metrics.deployments} icon={Box} tone="blue" foot="Recorded release attempts" />
              <Metric label="Failure rate" value={`${metrics.failureRate}%`} icon={ArrowDownRight} tone="amber" foot="Failed of completed deployments" />
              <Metric label="Unresolved incidents" value={metrics.incidentsOpen} icon={AlertTriangle} tone="amber" foot="Open and investigating" />
              <Metric label="Current risk score" value={topRisk ? `${topRisk.score}/100` : '—'} icon={ShieldCheck} tone="mint" foot={topRisk ? `${topRisk.level} · ${topRisk.service.name}` : 'No service risk assessment'} />
            </section>
            <section className="panel service-health-strip"><div className="panel-heading"><div><h2>Service health</h2><p>Current operational state from monitored service records</p></div><button className="text-link" onClick={() => { setLoading(true); setPage('Services') }}>All services <ArrowUpRight size={13} /></button></div>{dashboard.services.length ? <div className="service-health-list">{dashboard.services.slice(0, 8).map((service) => <div className="service-health-item" key={service._id}><span className={`health-mark ${service.status}`}><i /></span><span className="service-health-copy"><b>{service.name}</b><small>{service.environment}</small></span><span className={`status status-${service.status}`}>{service.status}</span></div>)}</div> : <EmptyState title="No services registered" detail="Create a service to start tracking operational health." />}{dashboard.rollbackRecommendations.length > 0 && <div className="overview-rollback"><span><ShieldCheck size={16} /> Latest rollback suggestions <small>· recommendation only; Shiplog never executes a rollback</small></span><div>{dashboard.rollbackRecommendations.slice(0, 3).map((item) => <div key={`${idOf(item.service)}-${item.environment}`}><b>{item.service?.name || 'Service'}</b><small>{item.environment}</small><strong>{item.version}</strong></div>)}</div></div>}</section>
            <section className="overview-grid"><article className="panel release-panel"><div className="panel-heading"><div><h2>Deployment cadence</h2><p>Successful and failed deployments over the last 7 days</p></div><span className="env-tag">7 days</span></div><div className="chart-legend"><span><i className="legend-success" /> Successful</span><span><i className="legend-failed" /> Failed</span></div>{dashboard.history.length ? <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={dashboard.history} margin={{ top: 14, right: 4, left: -24, bottom: 0 }}><defs><linearGradient id="successFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#4eae8a" stopOpacity={0.16} /><stop offset="95%" stopColor="#4eae8a" stopOpacity={0} /></linearGradient><linearGradient id="failFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#e87569" stopOpacity={0.12} /><stop offset="95%" stopColor="#e87569" stopOpacity={0} /></linearGradient></defs><CartesianGrid vertical={false} stroke="#edf0f1" strokeDasharray="3 5" /><XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#99a2a6', fontSize: 11 }} dy={10} /><Tooltip /><Area type="monotone" dataKey="success" name="Successful" stroke="#4eae8a" fill="url(#successFill)" strokeWidth={2.4} /><Area type="monotone" dataKey="failed" name="Failed" stroke="#e87569" fill="url(#failFill)" strokeWidth={2} /></AreaChart></ResponsiveContainer></div> : <EmptyState title="No releases in this period" detail="Record a deployment to populate release analytics." />}</article>
              <article className="panel risk-panel"><div className="panel-heading"><div><h2>Deployment risk</h2><p>Explainable 7-day service assessment</p></div></div>{topRisk ? <><div className="confidence"><div className="confidence-ring" style={{ background: `conic-gradient(${topRisk.score >= 50 ? '#d9916c' : '#50ad88'} 0 ${topRisk.score}%, #e7f2ed ${topRisk.score}% 100%)` }}><div className="ring-inner"><b>{topRisk.score}<small>/100</small></b><span>{topRisk.level}</span></div></div></div><div className="risk-reasons"><b>{topRisk.service.name}</b><ul>{topRisk.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>{dashboard.riskAssessments.length > 1 && <div className="service-risk-list" aria-label="All service risk assessments">{dashboard.riskAssessments.map((risk) => <div key={idOf(risk.service)}><span>{risk.service.name}</span><b>{risk.score} · {risk.level}</b></div>)}</div>}</div></> : <EmptyState title="No services to assess" detail="Add a service to calculate risk from its records." />}</article></section>
            <section className="bottom-grid"><article className="panel deployments-panel"><div className="panel-heading"><div><h2>Release activity</h2><p>Recent deployment records · version, environment and commit</p></div><button className="text-link" onClick={() => { setLoading(true); setPage('Deployments') }}>View all <ArrowUpRight size={13} /></button></div><DeploymentTable items={dashboard.deployments} onEdit={(record) => startEdit('Deployment', record)} onDelete={(record) => removeRecord('Deployment', record)} /></article><article className="panel incident-panel"><div className="panel-heading"><div><h2>Unresolved incidents</h2><p>Open and investigating records</p></div><span className="count-badge">{metrics.incidentsOpen}</span></div>{dashboard.incidents.length ? dashboard.incidents.map((incident) => <IncidentRow key={incident._id} incident={incident} onResolve={() => resolveIncident(incident)} onSimilar={() => showSimilar(incident)} similar={similar[incident._id]} />) : <EmptyState title="No unresolved incidents" detail="New incidents will appear here." />}<button className="incidents-footer" onClick={() => { setLoading(true); setPage('Incidents') }}>See incident history <ArrowUpRight size={13} /></button></article></section>
          </>}
        </> : <>
          <section className="page-heading list-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> MONGODB RECORDS</div><h1>{page}</h1><p>{page === 'Deployments' ? 'Browse, record, edit and remove persisted releases.' : page === 'Incidents' ? 'Investigate incidents and record verified resolutions.' : page === 'Services' ? 'Manage the services tracked by your team.' : 'Auditable changes recorded by the API.'}</p></div>{page !== 'Activity' && <button className="primary-button" onClick={() => startCreate(createKind)}><Plus size={16} /> {createLabel}</button>}</section>
          <section className="panel list-panel"><div className="list-toolbar">{page !== 'Activity' && <div className="search-wrap"><Search size={16} /><input value={search} onChange={(event) => { setLoading(true); setSearch(event.target.value); setPagination((current) => ({ ...current, page: 1 })) }} placeholder={`Search ${page.toLowerCase()}...`} /></div>}{page === 'Deployments' && <select value={filter} onChange={(event) => { setLoading(true); setFilter(event.target.value); setPagination((current) => ({ ...current, page: 1 })) }}><option value="">All statuses</option>{['pending', 'success', 'failed', 'rolled_back'].map((status) => <option key={status} value={status}>{status.replace('_', ' ')}</option>)}</select>}{page === 'Incidents' && <select value={filter} onChange={(event) => { setLoading(true); setFilter(event.target.value); setPagination((current) => ({ ...current, page: 1 })) }}><option value="">All statuses</option>{['open', 'investigating', 'resolved'].map((status) => <option key={status}>{status}</option>)}</select>}<span className="results-count">{pagination.total} records</span></div>
            {loading ? <LoadingState /> : !error && visible.length === 0 ? <EmptyState title={`No ${page.toLowerCase()} found`} detail={search || filter ? 'Try changing your search or filter.' : `Create a ${entityLabel(page) || 'record'} to get started.`} /> : !error && page === 'Deployments' ? <DeploymentTable items={visible} onEdit={(record) => startEdit('Deployment', record)} onDelete={(record) => removeRecord('Deployment', record)} /> : !error && page === 'Incidents' ? <div className="incident-list">{visible.map((incident) => <IncidentRow key={incident._id} incident={incident} expanded onResolve={() => resolveIncident(incident)} onEdit={() => startEdit('Incident', incident)} onDelete={() => removeRecord('Incident', incident)} onSimilar={() => showSimilar(incident)} similar={similar[incident._id]} />)}</div> : !error && page === 'Services' ? <div className="service-grid">{visible.map((service, index) => <article className="service-card" key={service._id}><div className={`service-logo logo-${index % 4}`}><Terminal size={19} /></div><span className={`status status-${service.status}`}><i />{service.status}</span><h3>{service.name}</h3><p>{service.description || 'No description provided.'}</p><div className="service-meta"><span><GitBranch size={13} />{service.repository || 'No repository'}</span><span className="env-tag">{service.environment}</span></div><div className="record-actions"><button onClick={() => startEdit('Service', service)}><Pencil size={13} /> Edit</button><button className="danger-action" onClick={() => removeRecord('Service', service)}><Trash2 size={13} /> Delete</button></div></article>)}</div> : !error && page === 'Activity' ? <div className="activity-feed">{visible.map((item) => <div className="feed-row" key={item._id}><span className="feed-icon"><Activity size={15} /></span><div><b>{item.description}</b><small>{item.entityType} · {item.action} · {item.performedBy} · {ago(item.createdAt)}</small></div></div>)}</div> : null}
            {!loading && !error && pagination.pages > 1 && <Pager pagination={pagination} onPage={(next) => { setLoading(true); setPagination((current) => ({ ...current, page: next })) }} />}
          </section>
          {page === 'Deployments' && <section className="panel rollback-panel"><div className="rollback-symbol"><ShieldCheck size={18} /></div><div><b>Latest successful deployments</b><p>Recommendations only. Shiplog never executes a rollback.</p></div><div className="recommendations">{dashboard.rollbackRecommendations.slice(0, 4).map((item) => <div key={`${idOf(item.service)}-${item.environment}`}><span>{item.service?.name || 'Service'} · {item.environment}</span><b>{item.version}</b></div>)}{dashboard.rollbackRecommendations.length === 0 && <span className="muted-cell">No successful deployment history yet.</span>}</div></section>}
        </>}
        <footer className="page-footer"><span>Shiplog <span>·</span> Releases, failures & fixes</span><span><i className={`live-dot ${connected ? '' : 'offline-dot'}`} />{connected ? 'API responding' : 'Waiting for API'}</span></footer>
      </div>
    </main>
    {modal && <RecordDialog kind={modal} editing={editing} form={form} setForm={setForm} services={dashboard.services} saving={saving} onClose={() => setModal('')} onSubmit={submit} />}
    {pendingDelete && <ConfirmDialog kind={pendingDelete.kind} name={pendingDelete.record.name || pendingDelete.record.version || pendingDelete.record.title} saving={saving} onCancel={() => setPendingDelete(null)} onConfirm={confirmDelete} />}
    {notice && <div className="toast"><span><Check size={14} /></span>{notice}</div>}
  </div>
}

function Metric({ label, value, icon: Icon, tone, foot }) {
  return <article className="metric-card"><div className="metric-top"><span>{label}</span><span className={`metric-icon ${tone}`}><Icon size={16} /></span></div><div className="metric-number">{value}</div><div className="metric-foot">{foot}</div></article>
}

function DeploymentTable({ items, onEdit, onDelete }) {
  if (!items?.length) return <EmptyState title="No deployments" detail="Record a deployment to start tracking releases." />
  return <div className="table-scroll"><table><thead><tr><th>RELEASE</th><th>ENVIRONMENT</th><th>STATUS</th><th>DEPLOYED</th><th>BY</th><th>ACTIONS</th></tr></thead><tbody>{items.map((item) => <tr key={item._id}><td><div className="release-cell"><span className={`release-icon ${item.status}`}><GitBranch size={15} /></span><span><b>{item.service?.name || 'Service'}</b><small>{item.version} · {item.commitHash || 'no commit'}</small></span></div></td><td><span className="env-tag">{item.environment}</span></td><td><span className={`status status-${item.status}`}><i />{item.status.replace('_', ' ')}</span></td><td className="muted-cell">{ago(item.deployedAt || item.createdAt)}</td><td>{item.deployedBy || 'Demo User'}</td><td><div className="record-actions compact"><button aria-label={`Edit ${item.version}`} onClick={() => onEdit?.(item)}><Pencil size={13} /></button><button aria-label={`Delete ${item.version}`} className="danger-action" onClick={() => onDelete?.(item)}><Trash2 size={13} /></button></div></td></tr>)}</tbody></table></div>
}

function IncidentRow({ incident, expanded = false, onResolve, onEdit, onDelete, onSimilar, similar }) {
  return <article className={`incident-row ${expanded ? 'incident-expanded' : ''}`}><div className={`severity-icon sev-${incident.severity}`}><AlertTriangle size={15} /></div><div className="incident-info"><div className="incident-title-line"><b>{incident.title}</b><span className={`severity-label ${incident.severity}`}>{incident.severity}</span></div><div className="incident-sub"><span>{incident.service?.name || 'Service'}</span><i>·</i><span>{incident.errorCategory}</span><i>·</i><span>{ago(incident.createdAt)}</span></div>{expanded && <p>{incident.description}</p>}{incident.resolution && <div className="resolution-note"><Check size={14} /> {incident.resolution}</div>}{similar && <div className="similar-results"><b>Similar historical failures</b>{similar.length ? similar.map((item) => <p key={item._id}>{item.title} · {item.status}{item.resolution ? ` — ${item.resolution}` : ''}</p>) : <p>No matching service and error category history.</p>}</div>}</div><span className={`status status-${incident.status}`}>{incident.status}</span><div className="record-actions compact"><button title="Find similar historical failures" onClick={onSimilar}><Search size={13} /></button>{expanded && <><button title="Edit incident" onClick={onEdit}><Pencil size={13} /></button><button className="resolve-button" onClick={onResolve}>{incident.status === 'resolved' ? 'Reopen' : 'Resolve'}</button><button aria-label="Delete incident" className="danger-action" onClick={onDelete}><Trash2 size={13} /></button></>}</div></article>
}

function RecordDialog({ kind, editing, form, setForm, services, saving, onClose, onSubmit }) {
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const hasServices = services.length > 0
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><form className="dialog" onSubmit={onSubmit}><div className="dialog-head"><div><span className="dialog-kicker">MONGODB RECORD</span><h2>{editing ? 'Edit' : 'New'} {kind.toLowerCase()}</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="Close"><X size={17} /></button></div>
    {kind === 'Service' ? <><Field label="Service name" required><input required maxLength="100" autoFocus value={form.name || ''} onChange={(event) => update('name', event.target.value)} /></Field><Field label="Description"><textarea maxLength="500" value={form.description || ''} onChange={(event) => update('description', event.target.value)} /></Field><Field label="Repository"><input maxLength="250" value={form.repository || ''} onChange={(event) => update('repository', event.target.value)} placeholder="org/repository" /></Field><div className="form-split"><Field label="Environment"><Select value={form.environment || 'production'} onChange={(value) => update('environment', value)} options={['production', 'staging', 'development']} /></Field><Field label="Status"><Select value={form.status || 'operational'} onChange={(value) => update('status', value)} options={['operational', 'degraded', 'down']} /></Field></div></> : <>
      {!hasServices && !editing && <p className="form-help">Create a service before adding a {kind.toLowerCase()}.</p>}
      <Field label="Service" required><select required disabled={!hasServices} value={form.service || ''} onChange={(event) => update('service', event.target.value)}><option value="">Select a service</option>{services.map((service) => <option key={service._id} value={service._id}>{service.name}</option>)}</select></Field>
      {kind === 'Deployment' ? <><div className="form-split"><Field label="Version" required><input required maxLength="80" autoFocus value={form.version || ''} onChange={(event) => update('version', event.target.value)} placeholder="v1.0.0" /></Field><Field label="Environment"><Select value={form.environment || 'production'} onChange={(value) => update('environment', value)} options={['production', 'staging', 'development']} /></Field></div><Field label="Commit hash"><input maxLength="100" value={form.commitHash || ''} onChange={(event) => update('commitHash', event.target.value)} /></Field><Field label="Outcome"><Select value={form.status || 'success'} onChange={(value) => update('status', value)} options={['success', 'failed', 'pending', 'rolled_back']} /></Field>{form.status === 'failed' && <Field label="Failure reason"><textarea maxLength="1000" value={form.failureReason || ''} onChange={(event) => update('failureReason', event.target.value)} /></Field>}</> : <><Field label="Incident title" required><input required maxLength="150" autoFocus value={form.title || ''} onChange={(event) => update('title', event.target.value)} /></Field><Field label="Description" required><textarea required maxLength="2000" value={form.description || ''} onChange={(event) => update('description', event.target.value)} /></Field><div className="form-split"><Field label="Severity"><Select value={form.severity || 'medium'} onChange={(value) => update('severity', value)} options={['low', 'medium', 'high', 'critical']} /></Field><Field label="Category"><Select value={form.errorCategory || 'application'} onChange={(value) => update('errorCategory', value)} options={['application', 'database', 'network', 'configuration', 'other']} /></Field></div><Field label="Resolution"><textarea maxLength="2000" value={form.resolution || ''} onChange={(event) => update('resolution', event.target.value)} /></Field><Field label="Status"><Select value={form.status || 'open'} onChange={(value) => update('status', value)} options={['open', 'investigating', 'resolved']} /></Field></>}
    </>}
    <div className="dialog-actions"><button type="button" className="secondary-button" onClick={onClose} disabled={saving}>Cancel</button><button className="primary-button" type="submit" disabled={saving || (kind !== 'Service' && !hasServices)}><Check size={15} /> {saving ? 'Saving…' : 'Save to MongoDB'}</button></div></form></div>
}

function ConfirmDialog({ kind, name, saving, onCancel, onConfirm }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onCancel() }}><section className="dialog confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title"><div className="dialog-head"><div><span className="dialog-kicker">DESTRUCTIVE ACTION</span><h2 id="confirm-title">Delete {kind.toLowerCase()}?</h2></div><button type="button" className="icon-button" onClick={onCancel} aria-label="Close" disabled={saving}><X size={17} /></button></div><p className="confirm-copy">This will permanently remove <b>{name}</b> from Shiplog. This action cannot be undone.</p><div className="dialog-actions"><button className="secondary-button" onClick={onCancel} disabled={saving}>Keep record</button><button className="danger-button" onClick={onConfirm} disabled={saving}><Trash2 size={15} />{saving ? 'Deleting…' : 'Delete record'}</button></div></section></div>
}

function Field({ label, required, children }) { return <label className="form-field"><span>{label}{required && <i> *</i>}</span>{children}</label> }
function Select({ value, onChange, options }) { return <select value={value} onChange={(event) => onChange(event.target.value)}>{options.map((option) => <option key={option} value={option}>{option.replace('_', ' ')}</option>)}</select> }
function EmptyState({ title, detail }) { return <div className="empty-state"><b>{title}</b><span>{detail}</span></div> }
function LoadingState() { return <div className="loading-state" role="status" aria-live="polite"><div className="loading-skeleton" aria-hidden="true"><i /><i /><i /></div><span className="spinner" />Loading live records from Shiplog…</div> }
function Pager({ pagination, onPage }) { return <div className="pager"><span>Page {pagination.page} of {pagination.pages}</span><div><button disabled={pagination.page <= 1} onClick={() => onPage(pagination.page - 1)}>Previous</button><button disabled={pagination.page >= pagination.pages} onClick={() => onPage(pagination.page + 1)}>Next</button></div></div> }
