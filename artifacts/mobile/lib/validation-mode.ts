export async function selectValidationMode(input:{restricted:boolean;prepared:boolean;probe:()=>Promise<boolean>}):Promise<'online'|'offline'>{
 const connected=input.restricted?false:await input.probe();
 if(connected===true)return 'online';
 if(connected!==false||!input.prepared)throw new Error('No prepared offline authorization');
 return 'offline';
}
