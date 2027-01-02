import { CircleUserRound, Camera, CirclePlay, MessageCircle } from 'lucide-react';

const profiles = [
  {label:'Instagram', Icon:Camera, url:'https://www.instagram.com/sehatslotadmin/'},
  {label:'YouTube', Icon:CirclePlay, url:'https://www.youtube.com/@SehatSlot-c3l'},
  {label:'Facebook · Muneeb Rana', Icon:CircleUserRound, url:'https://www.facebook.com/profile.php?id=61598228707164'},
];

export function ContactLinks({footer=false}:{footer?:boolean}){
  return <div className="mt-4 space-y-2 text-sm">
    <a href="https://wa.me/923341249969" target="_blank" rel="noopener noreferrer"
      className={footer?'inline-flex min-h-11 flex-wrap items-center gap-2 hover:underline':'btn-primary flex-wrap'}>
      <MessageCircle size={18} aria-hidden/> WhatsApp <span>+92 334 1249969</span>
    </a>
    <div className="flex flex-wrap gap-x-4">
      {profiles.map(({label,Icon,url})=><a key={label} href={url} target="_blank" rel="noopener noreferrer"
        className={`inline-flex min-h-11 items-center gap-2 hover:underline ${footer?'text-white':'text-sehat-700'}`}>
        <Icon size={17} aria-hidden/>{label}
      </a>)}
    </div>
  </div>;
}
