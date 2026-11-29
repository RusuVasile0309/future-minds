export type FieldType =
  | "text"
  | "textarea"
  | "number"
  | "select"
  | "multiselect"
  | "date"
  | "boolean"
  | "file"
  | "email"
  | "phone"

export interface FieldOption {
  value: string
  label: string
}

export interface FieldValidation {
  min?: number
  max?: number
  // Valoarea trebuie să fie un număr întreg (ex.: nr. frați/surori).
  integer?: boolean
  minLength?: number
  maxLength?: number
  regex?: string
  fileTypes?: string[]
  maxSizeMB?: number
  // Restricționează caracterele acceptate la tastare:
  // "name" = doar litere (cu diacritice), spațiu, cratimă, apostrof;
  // "digits" = doar cifre.
  inputFilter?: "name" | "digits"
}

// Sursă dinamică de opțiuni pentru câmpurile în cascadă (rezolvată în client din
// dataset-uri: universități, discipline Bac). Câmpurile cu opțiuni statice au
// `options` populat și `optionsSource` absent.
export type OptionSource = "faculty" | "specialization" | "study_language" | "bac_subject"

// O condiție elementară pe un alt câmp din formular.
export interface FieldCondition {
  field: string
  // Afișează când `field` este exact egal cu această valoare.
  equals?: string | number | boolean
  // Afișează când valoarea (booleană) a lui `field` corespunde: true = bifat, false = nebifat.
  truthy?: boolean
  // Afișează când valoarea (ca număr) a lui `field` este >= această valoare. Ex.: an de studiu.
  gte?: number
}

// Vizibilitate condiționată: `all` = ȘI logic, `any` = SAU logic.
export interface VisibleWhen {
  all?: FieldCondition[]
  any?: FieldCondition[]
}

// Câmp calculat automat din alte câmpuri (read-only în formular).
export interface ComputedField {
  // `average` = media aritmetică a câmpurilor din `from` care AU valoare (ignoră cele goale);
  //   ex.: media facultate pe semestrele încheiate.
  // `average_zero_fill` = media pe numitor FIX `from.length`, tratând câmpurile goale ca 0;
  //   întoarce null doar dacă TOATE lipsesc (ex.: implicare neevaluată încă → N/A).
  kind: "average" | "average_zero_fill"
  from: string[]
}

export interface FormField {
  id: string
  sectionId: string
  key: string
  label: string
  helpText: string | null
  type: FieldType
  required: boolean
  options: FieldOption[] | null
  validation: FieldValidation | null
  scorable: boolean
  sortOrder: number
  archived: boolean
  // ── Comportamente ale schemei statice ──────────────────────────────────────
  // Opțiuni derivate dintr-un dataset în funcție de `dependsOn` (cascadă).
  optionsSource?: OptionSource
  // Câmpurile-părinte de care depinde acest câmp (cascadă / excludere reciprocă).
  dependsOn?: string[]
  // Afișat doar când condițiile sunt îndeplinite (altfel ascuns și ignorat la validare).
  visibleWhen?: VisibleWhen
  // Câmp boolean care trebuie să fie `true` pentru a trece validarea (consimțăminte).
  requiredTrue?: boolean
  // Boolean afișat ca o singură bifă (implicit nebifată = „Nu"), nu ca butoane Da/Nu.
  checkbox?: boolean
  // Valoarea unei bife când candidatul n-a atins-o (implicit `false`).
  defaultChecked?: boolean
  // Lățime pe un grid de 12 coloane (implicit 12 = rând întreg). Ex: 9 = 75%, 3 = 25%.
  colSpan?: number
  // Câmp calculat automat (read-only) — valoarea se derivă din alte câmpuri.
  computed?: ComputedField
  // Câmp derivat: NU se randează în formular și nu se validează, dar rămâne
  // disponibil pentru scoring (valoarea se calculează la ranking). Ex: statut orfan.
  derived?: boolean
  // Aliniere orizontală a câmpului în celula sa (implicit stânga).
  align?: "center"
  // Permite încărcarea mai multor fișiere pentru același câmp (doar `type: file`).
  multiple?: boolean
}

export interface FormSection {
  id: string
  title: string
  description: string | null
  sortOrder: number
  fields: FormField[]
}
