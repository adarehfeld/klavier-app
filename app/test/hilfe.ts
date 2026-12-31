import { readFileSync } from 'node:fs'
import { liesMusicXml } from '../src/kern/einlesen'
export const datei = (name: string) => readFileSync(`../beispiele/${name}.musicxml`, 'utf8')
export const lade = (name: string) => liesMusicXml(datei(name))
