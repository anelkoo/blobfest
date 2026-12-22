import '@fontsource-variable/baloo-2'
import { mount } from 'svelte'
import './app.css'
import Host from './Host.svelte'
import Phone from './Phone.svelte'

mount(location.pathname === '/host' ? Host : Phone, { target: document.getElementById('app')! })
