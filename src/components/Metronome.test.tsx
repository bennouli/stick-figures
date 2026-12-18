import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { describe, expect, it } from 'vitest'
import { MetronomeProvider } from '../audio/MetronomeContext'
import { Metronome } from './Metronome'
import { MetronomeBar } from './MetronomeBar'

const renderIn = (ui: ReactElement) => render(<MetronomeProvider>{ui}</MetronomeProvider>)
const button = (name: string | RegExp) => screen.getByRole('button', { name })

describe('Metronome', () => {
  const bpm = () => screen.getByRole('status').textContent

  it('changes the tempo with the slower and faster buttons', async () => {
    renderIn(<Metronome />)
    expect(bpm()).toBe('90BPM')
    await userEvent.pointer({ keys: '[MouseLeft]', target: button('Faster') })
    expect(bpm()).toBe('91BPM')
    await userEvent.pointer({ keys: '[MouseLeft]', target: button('Slower') })
    await userEvent.pointer({ keys: '[MouseLeft]', target: button('Slower') })
    expect(bpm()).toBe('89BPM')
  })

  it('cycles a beat through accented, normal and muted', async () => {
    renderIn(<Metronome />)
    await userEvent.click(button('Beat 1: accented'))
    await userEvent.click(button('Beat 1: normal'))
    expect(button('Beat 1: muted')).toBeTruthy()
    await userEvent.click(button('Beat 1: muted'))
    expect(button('Beat 1: accented')).toBeTruthy()
  })

  it('adds and removes beats', async () => {
    renderIn(<Metronome />)
    await userEvent.click(button('More beats'))
    expect(button(/^Beat 5/)).toBeTruthy()
    await userEvent.click(button('Fewer beats'))
    await userEvent.click(button('Fewer beats'))
    expect(screen.queryByRole('button', { name: /^Beat 4/ })).toBeNull()
  })

  it('does not change anything when a caption is tapped', async () => {
    renderIn(<Metronome />)
    await userEvent.click(screen.getByText('Beats per bar'))
    await userEvent.click(screen.getByText('Subdivision'))
    expect(screen.getAllByRole('button', { name: /^Beat \d/ })).toHaveLength(4)
    expect(screen.getByRole('button', { name: '♩', pressed: true })).toBeTruthy()
  })

  it('names the control groups by their captions', () => {
    renderIn(<Metronome />)
    expect(screen.getByRole('group', { name: 'Beats per bar' })).toBeTruthy()
    expect(screen.getByRole('group', { name: 'Subdivision' })).toBeTruthy()
  })

  it('picks one subdivision and enables its volume for anything but quarters', async () => {
    renderIn(<Metronome />)
    const subVolume = () => screen.getByRole('slider', { name: 'Subdivision volume' }) as HTMLInputElement
    expect(screen.getByRole('button', { name: '♩', pressed: true })).toBeTruthy()
    expect(subVolume().disabled).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: '♫' }))
    expect(screen.getByRole('button', { name: '♫', pressed: true })).toBeTruthy()
    expect(screen.getByRole('button', { name: '♩', pressed: false })).toBeTruthy()
    expect(subVolume().disabled).toBe(false)
  })
})

describe('MetronomeBar', () => {
  const bpm = () => screen.getByText((_, el) => el?.tagName === 'SPAN' && /BPM$/.test(el.textContent ?? '')).textContent

  it('nudges the tempo by one and by five', async () => {
    renderIn(<MetronomeBar />)
    await userEvent.click(button('5 BPM faster'))
    await userEvent.click(button('1 BPM faster'))
    expect(bpm()).toBe('96 BPM')
    await userEvent.click(button('5 BPM slower'))
    await userEvent.click(button('1 BPM slower'))
    expect(bpm()).toBe('90 BPM')
  })
})
