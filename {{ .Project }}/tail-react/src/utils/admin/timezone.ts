import { useEffect, useState } from "react";
import {apiRequest} from "@/api/client";
import { effectiveTimezone } from "./model";
const key = "tail-react-timezone";
export function readAdminTimezone() {
  return effectiveTimezone(localStorage.getItem(key) ?? undefined);
}
export function setAdminTimezone(value: string) {
  localStorage.setItem(key, value);
  window.dispatchEvent(new Event("cinch-timezone-changed"));
}
export function useSelectedTimezone() {
  const [zone, setZone] = useState(readAdminTimezone);
  useEffect(() => {
    const changed = () => setZone(readAdminTimezone());
    window.addEventListener("cinch-timezone-changed", changed);
    window.addEventListener("storage", changed);
    return () => {
      window.removeEventListener("cinch-timezone-changed", changed);
      window.removeEventListener("storage", changed);
    };
  }, []);
  return zone;
}
interface TimezoneChoice {value:string; name:Record<string,string>;enabled:boolean; sort:number;region:string}
let options:Promise<TimezoneChoice[]>|undefined;
export async function searchTimezones(query:string,locale:string){
  options??=apiRequest<{items:TimezoneChoice[]}>("/pub/timezones",{auth:false})
    .then(result=>result.items.filter(item=>item.enabled).sort((a,b)=>a.sort-b.sort))
    .catch(err=>{options=undefined;throw err;});
  const needle=query.trim().toLowerCase();
  return (await options).filter(item=>[item.value,item.name[locale]??"",item.region].some(s=>s.toLowerCase().includes(needle)))
    .map(item=>({value:item.value,label:item.value}));
}
