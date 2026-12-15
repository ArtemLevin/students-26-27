// Fail closed on template changes instead of silently publishing a broken file.
export function slot(source,token,value){
  const parts=source.split(token);
  if(parts.length!==2)throw Error('Missing or repeated dashboard template slot: '+token);
  return parts[0]+value+parts[1];
}
