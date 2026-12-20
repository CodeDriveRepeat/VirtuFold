import { useEffect, useState } from 'react';
type Resource = { id: string; name: string; detail: string; file?: string };
export function HostResources({ kind }: { kind: 'network' | 'disk' }) {
 const [rows, setRows] = useState<Resource[]>([]), [error, setError] = useState(''), [busy, setBusy] = useState(false);
 async function request(method = 'GET', id = '') {
  setBusy(true); setError('');
  try {
   const session = await fetch('/api/session').then(r => r.json());
   const response = await fetch(`/api/resources/${kind}${id ? '/' + id : ''}`, { method, headers: { 'X-VirtuFold-Token': session.token } });
   const data = await response.json(); if (!response.ok) throw new Error(data.error);
   const listResponse = await fetch(`/api/resources/${kind}`);
   const list = await listResponse.json();
   if (!listResponse.ok) throw new Error(list.error);
   setRows(list);
  } catch (e) { setError(String(e)); } finally { setBusy(false); }
 }
 useEffect(() => { setRows([]); void request(); }, [kind]);
 return <section className="host-resources"><h2>Real host {kind === 'network' ? 'networks' : 'disks'} · temporary workspace</h2>
 <p>{kind === 'network' ? 'Create an isolated L2 network without routing, a host gateway, or DHCP.' : 'Create a real 64 MiB sparse QCOW2 disk. It is not attached to a VM.'} Resources are tracked for this service session; remove them before restarting the service.</p>
 <button className="primary" disabled={busy} onClick={() => request('POST')}>Create temporary {kind}</button>
 <button disabled={busy} onClick={() => request()}>Refresh temporary {kind}s</button>
 {error && <p role="alert">{error}</p>}
 <table className="resource-table"><thead><tr><th>Name</th><th>Details</th><th>Action</th></tr></thead><tbody>{rows.map(row => <tr key={row.id}><td>{row.name}</td><td>{row.detail}{row.file && <small>{row.file}</small>}</td><td><button disabled={busy} onClick={() => { if (window.confirm(`Remove temporary ${kind} ${row.name}? This deletes the test resource.`)) void request('DELETE', row.id); }}>Remove temporary {kind}</button></td></tr>)}</tbody></table>
 {!rows.length && <p>No temporary {kind}s in this service session.</p>}</section>;
}
