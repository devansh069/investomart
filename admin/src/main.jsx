import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

const states = { pending: 'Pending', changes_requested: 'Edits requested', approved: 'Approved', rejected: 'Rejected' };
const decisions = { approved: 'Approve', changes_requested: 'Request edits', rejected: 'Reject' };
const date = value => value ? new Date(value.replace(' ', 'T')).toLocaleString('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
}) : 'Date unavailable';

async function api(path, body, signal) {
  const response = await fetch('/api/v1/local-review/' + path, {
    method: body ? 'PATCH' : 'GET', signal,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.success) {
    throw new Error(Object.values(result.errors || {}).flat()[0] || result.message || 'Unable to reach the review service.');
  }
  return result.data;
}

function Brand() {
  return <div className="brand">
    <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><rect width="34" height="34" rx="9" fill="#c4ed94"/>
      <path fill="#12382c" d="M7 26V13l6-4v17zm8 0V6l6 4v16zm8 0V13l5 4v9z"/></svg>
    InvestorMart <span>ADMIN</span>
  </div>;
}

function retryPhoto(event) {
  const img = event.currentTarget;
  const match = img.src.match(/^(https:\/\/investormart\.s3\.ap-south-1\.amazonaws\.com\/)(?:property_folder\/[^/]+|galery_image)\/([^/]+)$/);
  if (!match) return;
  const [, base, name] = match;
  const first = img.dataset.original ||= img.src;
  const urls = [...new Set([first, base + 'property_folder/property_gallary/' + name, base + 'galery_image/' + name])];
  const next = urls[urls.indexOf(img.src) + 1];
  if (!next) return;
  img.src = next;
  if (img.parentElement.tagName === 'A') img.parentElement.href = next;
}

function Review({ data, onDone, onRefresh }) {
  const { listing: p, state, history, version } = data;
  const photos = p.images?.length ? p.images : p.image_url ? [p.image_url] : [];
  const [photo, setPhoto] = useState(0);
  const [decision, setDecision] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const specs = {
    'Listed by': p.provider.name, 'Provider type': p.provider.type, Company: p.provider.company,
    Category: p.type, 'Listing type': p.listing_type, 'Asking price (₹)': p.price?.toLocaleString('en-IN'),
    'Deposit (₹)': p.deposit, Address: p.address, Bedrooms: p.bedrooms_label, Bathrooms: p.bathrooms,
    Area: p.area_sqft && [p.area_sqft, p.area_unit].join(' '), Furnishing: p.furnishing,
    ...p.details,
  };
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('properties/' + p.source_id + '/review',
        { version, decision, reason: reason.trim() || null });
      onDone(p.title + ' · ' + states[decision]);
    } catch (err) { setError(err.message); setBusy(false); }
  }
  return <article className="panel detail">
    <div className="line"><small>IM-{p.source_id} · {date(data.submitted_at)}</small><span className={'badge ' + state}>{states[state]}</span></div>
    <h2>{p.title}</h2><p>{[p.location, p.city].filter(Boolean).join(', ')}</p>
    {photos.length > 0 ? <div className="gallery">
      <a key={photos[photo]} href={photos[photo]} target="_blank" rel="noreferrer"><img onError={retryPhoto} className="hero" src={photos[photo]} alt={p.title + ' photo ' + (photo + 1)}/></a>
      {photos.length > 1 && <div className="thumbs">{photos.map((src, index) =>
        <button key={src} aria-pressed={photo === index} onClick={() => setPhoto(index)}>
          <img onError={retryPhoto} src={src} alt={'Photo ' + (index + 1)}/></button>)}</div>}
    </div> : <p className="empty">No photos available</p>}
    <h3>Listing details</h3>
    <dl>{Object.entries(specs).filter(([key, value]) => value != null && value !== '' && key !== 'legacy_project_id').map(([key, value]) =>
      <div key={key}><dt>{key.replaceAll('_', ' ')}</dt><dd>{String(value)}</dd></div>)}</dl>
    {p.description && <><h3>Description</h3><p className="copy">{p.description}</p></>}
    {!!p.amenities?.length && <><h3>Amenities</h3><p>{p.amenities.join(' · ')}</p></>}
    <h3>Review history</h3>
    {history.map((event, i) => <div key={i} className="event">
      <strong>{states[event.to_status] || event.to_status}</strong> · {date(event.acted_at)}
      {event.acted_by_account_id && ' · Admin #' + event.acted_by_account_id}
      {event.reason && <p className="copy">{event.reason}</p>}
    </div>)}
    {state === 'pending' && <form className="actions" onSubmit={submit}>
      {decision ? <>
        <h3>{decisions[decision]} · {p.title}</h3>
        {decision === 'approved' ? <p>This will publish the property to customers.</p> :
          <label>{decision === 'rejected' ? 'Reason for rejection (final)' : 'What should the builder change?'}
            <textarea autoFocus required maxLength={2000} rows={3} value={reason} onChange={e => setReason(e.target.value)}/>
          </label>}
        <div className="buttons"><button type="button" disabled={busy} onClick={() => { setDecision(''); setReason(''); setError(''); }}>Cancel</button>
          <button className={decision === 'rejected' ? 'danger' : 'primary'} disabled={busy || (decision !== 'approved' && !reason.trim())}>
            {busy ? 'Saving…' : decision === 'approved' ? 'Confirm approval' : decision === 'rejected' ? 'Confirm rejection' : 'Send to builder'}
          </button></div>
      </> : <div className="buttons">{Object.entries(decisions).map(([key, label]) =>
        <button type="button" key={key} className={key === 'approved' ? 'primary' : key === 'rejected' ? 'danger' : ''}
          onClick={() => setDecision(key)}>{label}</button>)}</div>}
      {error && <div role="alert" className="error">{error} <button type="button" onClick={onRefresh}>Reload</button></div>}
    </form>}
  </article>;
}

function Enquiries() {
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setData(null);
    api('inquiries?page=' + page, null, controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [page, revision]);
  return <main className="workspace">
    <div className="line"><h1>Enquiries {data && '(' + data.total + ')'}</h1>
      <button onClick={() => setRevision(n => n + 1)}>Refresh</button></div>
    {error && <p role="alert" className="error">{error}</p>}
    {!data && !error && <p>Loading enquiries…</p>}
    {data?.total === 0 && <p className="panel empty">No enquiries yet.</p>}
    <div className="requests">{data?.inquiries.map(item => {
      const property = item.property;
      const label = item.purpose === 'visit' ? 'Visit request' : item.purpose === 'callback' ? 'Contact request' : 'Property enquiry';
      return <article key={item.id} className="panel request">
        <div className="line"><small>{label}</small><span className="badge">{item.status}</span></div>
        <h2>{property?.title || item.property_title || 'Property'} · #{item.listing_id}</h2>
        <p>{date(item.created_at)}</p>
        <dl>{Object.entries({
          'Listed by': property?.provider?.name || 'Provider unavailable',
          Client: item.customer_name, Phone: item.customer_phone, Email: item.customer_email, Visit: item.visit_date,
        }).filter(([,value]) => value).map(([key,value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
        {item.message && <p className="copy">{item.message}</p>}
      </article>;
    })}</div>
    {data?.pages > 1 && <div className="line pagination">
      <button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
      {page} / {data.pages}
      <button disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button>
    </div>}
  </main>;
}

function Portal() {
  const [enquiries, setEnquiries] = useState(false);
  return <>
    <header><Brand/><button onClick={() => setEnquiries(value => !value)}>
      {enquiries ? 'Property reviews' : 'Enquiries'}
    </button></header>
    {enquiries ? <Enquiries/> : <Reviews/>}
  </>;
}

function Reviews() {
  const [state, setState] = useState('pending');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [list, setList] = useState(null);
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const refresh = () => { setDetail(null); setRevision(n => n + 1); };
  useEffect(() => {
    const cancel = new AbortController();
    setList(null); setDetail(null); setSelected(null); setError('');
    const timer = setTimeout(async () => {
      try {
        const data = await api('properties?' + new URLSearchParams({status: state, search: query, page}), null, cancel.signal);
        if (cancel.signal.aborted) return;
        if (page > data.pages) { setPage(data.pages); return; }
        setList(data); setSelected(data.items[0]?.id || null);
      } catch (err) { if (!cancel.signal.aborted) setError(err.message); }
    }, query ? 250 : 0);
    return () => { clearTimeout(timer); cancel.abort(); };
  }, [state, query, page, revision]);
  useEffect(() => {
    if (!selected) return;
    const cancel = new AbortController();
    setDetail(null); setError('');
    api('properties/' + selected, null, cancel.signal)
      .then(data => { if (!cancel.signal.aborted) setDetail(data); })
      .catch(err => { if (!cancel.signal.aborted) setError(err.message); });
    return () => cancel.abort();
  }, [selected]);
  return <>
    <main className="workspace">
      <div className="line"><h1>Property reviews</h1><button onClick={refresh}>↻ Refresh</button></div>
      <nav>{Object.entries(states).map(([key, label]) => <button key={key} aria-pressed={state === key}
        onClick={() => { setState(key); setPage(1); setNotice(''); }}>{label} <b>{list ? list.counts[key] || 0 : '…'}</b></button>)}</nav>
      {notice && <div className="success" role="status">{notice}</div>}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="layout">
        <aside className="panel">
          <input type="search" aria-label="Search by title or ID" placeholder="Search by title or ID" maxLength={100} value={query}
            onChange={e => { setQuery(e.target.value); setPage(1); setNotice(''); }}/>
          {list?.items.map(item => <button key={item.id} aria-pressed={selected === item.id}
            onClick={() => { setSelected(item.id); setNotice(''); }}>
            <small>IM-{item.id} · {date(item.submitted_at)}</small>
            <strong>{item.title}</strong><span>{item.property_type}</span>
          </button>)}
          {list?.pages > 1 && <div className="line pagination">
            <button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            {page} / {list.pages}
            <button disabled={page >= list.pages} onClick={() => setPage(page + 1)}>Next</button>
          </div>}
        </aside>
        {detail && String(detail.listing.source_id) === String(selected)
          ? <Review key={selected} data={detail} onRefresh={refresh} onDone={text => { setNotice(text); refresh(); }}/>
          : <div className="panel empty">{error ? 'Refresh to try again.' : list && !list.items.length ? 'No matching properties in this queue.' : 'Loading properties…'}</div>}
      </div>
    </main>
  </>;
}

createRoot(document.getElementById('root')).render(<Portal/>);
