export type Position = {lat:number;lon:number};

export function nearbySearch(value:string) {
  const phrase = /\b(?:near[\s-]*(?:me|by|my (?:current )?location)|nearest|closest|around me|my location|current location|(?:mer[eyai]|hamare) (?:ke? )?(?:paas|pas|qareeb|kareeb|nazdeek|aas paas)|aas paas)\b|میرے (?:قریب|پاس)/gi;
  const near = phrase.test(value);
  const rest = near ? value.replace(phrase,' ').replace(/\b(?:find|show|me|to|in|karachi|the|a)\b/gi,' ') : value;
  const kind = near && /\bclinics?\b/i.test(rest) ? 'clinic' : near && /\bhospitals?\b/i.test(rest) ? 'hospital' : '';
  return {near,kind,term:(near ? rest.replace(/\b(?:clinics?|hospitals?)\b/gi,' ') : rest).trim().replace(/\s+/g,' ')};
}

export function metres(a:Position,b:Position){
  const rad=Math.PI/180;
  const h=Math.sin((a.lat-b.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((a.lon-b.lon)*rad/2)**2;
  return 12742000*Math.asin(Math.sqrt(h));
}

export function inKarachi(p:Position){
  return p.lat>=24.735 && p.lat<=25.12 && p.lon>=66.86 && p.lon<=67.37;
}

// Maps resolves the live origin. Never put the user's location in the URL.
export function directionsUrl(p:Position){
  if(!inKarachi(p)) return undefined;
  const query=new URLSearchParams({api:'1',destination:`${p.lat},${p.lon}`,dir_action:'navigate'});
  return 'https://www.google.com/maps/dir/?'+query;
}
