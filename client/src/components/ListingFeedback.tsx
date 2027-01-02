import { Link } from 'react-router-dom';

export function ListingFeedback({label, loading, retry, count=3}:{
  label:string; loading:boolean; retry:()=>void; count?:number;
}) {
  if(!loading) return <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
    <p role="alert">We couldn't load {label}. Check your connection and try again.</p>
    <button type="button" className="btn-secondary" onClick={retry}>Retry {label}</button>
  </div>;
  return <div role="status" className="listing-loading">
    <span className="sr-only">Loading {label}…</span>
    {Array.from({length:count},(_,i)=><div className="card" key={i} aria-hidden="true">
      <div/><div/><div/><div/><div/>
    </div>)}
  </div>;
}

export function NoListings({label,to,action}:{label:string;to:string;action:string}){
  return <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
    <p>No {label} listed yet.</p><Link className="btn-secondary" to={to}>{action}</Link>
  </div>;
}
