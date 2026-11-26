import * as calculators from './calculations.js'

const format = new Intl.NumberFormat('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
for (const form of document.querySelectorAll('[data-calc]')) {
  const inputs = [...form.querySelectorAll('input')]
  const outputs = [...form.querySelectorAll('output')]
  const update = () => {
    const values = inputs.every(input => input.validity.valid)
      ? [].concat(calculators[form.dataset.calc](...inputs.map(input => input.valueAsNumber)))
      : []
    outputs.forEach((output, index) => {
      output.value = Number.isFinite(values[index])
        ? format.format(values[index]) + ' ' + output.dataset.unit
        : '—'
    })
  }
  form.addEventListener('input', update)
  form.addEventListener('submit', event => event.preventDefault())
  update()
}
