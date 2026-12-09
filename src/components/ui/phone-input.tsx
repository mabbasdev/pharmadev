"use client";

import type { ComponentProps } from "react";
import { Input } from "./input";
import { phoneInput } from "@/lib/phone";

export function PhoneInput(props:Omit<ComponentProps<typeof Input>,"type"|"inputMode"|"pattern"|"onInput">){
  return <Input {...props} type="tel" inputMode="tel" pattern={String.raw`(?=(?:\D*\d){7,15}\D*$)\+?[0-9 \(\)\-]+`}
    title="Enter a phone number with 7 to 15 digits"
    onInput={event=>{const field=event.currentTarget;const next=phoneInput(field.value);if(next!==field.value)field.value=next;}}/>;
}
