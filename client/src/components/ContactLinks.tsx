const profiles = [
  ['WhatsApp','https://wa.me/923341249969'],
  ['Instagram','https://www.instagram.com/sehatslotadmin/'],
  ['TikTok','https://www.tiktok.com/@sehatslot'],
  ['YouTube','https://www.youtube.com/@SehatSlot-c3l'],
  ['Facebook','https://www.facebook.com/profile.php?id=61598228707164'],
];

export function ContactLinks({footer=false}:{footer?:boolean}){
  return <div className={'social-links'+(footer?' on-green':'')}>
    {profiles.map(([label,url])=><a key={label} href={url} target="_blank" rel="noopener noreferrer" aria-label={label} title={label}>
      <img width="21" height="21" src={'/brands/'+label.toLowerCase()+'.svg'} alt=""/>
      {!footer && label}
    </a>)}
  </div>;
}
