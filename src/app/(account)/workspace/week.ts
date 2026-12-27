// Treat database dates as calendar days. Only "today" depends on the viewer's time zone.
export function localDay() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset()*60000).toISOString().slice(0,10)
}

export function shift(day:string, amount:number) {
  const date = new Date(day+'T00:00:00Z')
  date.setUTCDate(date.getUTCDate()+amount)
  return date.toISOString().slice(0,10)
}

export function monday(day:string) {
  const weekday = new Date(day+'T00:00:00Z').getUTCDay()
  return shift(day,-((weekday+6)%7))
}

export function validDay(day:unknown): day is string {
  return typeof day === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(day) &&
    day >= '1001-01-01' && day <= '9998-12-31' && Number.isFinite(Date.parse(day)) && shift(day,0) === day
}

export const weekDate = new Intl.DateTimeFormat('en-US',{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'})
