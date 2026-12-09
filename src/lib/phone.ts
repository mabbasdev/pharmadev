export function phoneInput(value:string){
  return value.replace(/[^0-9+() -]/g,"").replace(/(?!^)\+/g,"");
}

export function validPhone(value:string){
  return /^\+?[0-9() -]+$/.test(value)&&/^\d{7,15}$/.test(value.replace(/\D/g,""));
}
