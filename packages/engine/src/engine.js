import { Engine } from '@veneer-ts/engines'
import modules from 'kiln:modules'
import './kiln.css'

export default class KilnEngine extends Engine {
  engineName = 'kiln'
  modules = modules
  dependencies = { services: ['kiln-host'] }
}
