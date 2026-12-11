/**
 * @jest-environment jsdom
 *
 * The admin field must never delete a language it wasn't asked to change. It used to rebuild every
 * value as `{ en, ro }`, so editing one Romanian word in a landing page dropped its Russian, and an
 * untouched language was written back as '' (which blocks the guest page's fallback).
 */
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MultilingualInput, applyEdit, tabsFor } from '../multilingual-input';

describe('applyEdit', () => {
  it('keeps every other language when one is edited', () => {
    expect(applyEdit({ en: 'Hi', ro: 'Salut', ru: 'Привет' }, 'ro', 'Bună')).toEqual({ en: 'Hi', ro: 'Bună', ru: 'Привет' });
  });

  it('does not invent an empty language that was absent', () => {
    expect(applyEdit({ ro: 'Salut' }, 'ro', 'Bună')).toEqual({ ro: 'Bună' });
    expect(applyEdit(undefined, 'en', 'Hi')).toEqual({ en: 'Hi' });
  });

  it('still treats a plain string as English', () => {
    expect(applyEdit('Hello', 'ro', 'Salut')).toEqual({ en: 'Hello', ro: 'Salut' });
  });

  it('keeps an intentionally cleared language as empty', () => {
    expect(applyEdit({ en: 'Hi', ro: 'Salut' }, 'en', '')).toEqual({ en: '', ro: 'Salut' });
  });
});

describe('tabsFor', () => {
  it('offers the live languages, then any other language the value holds', () => {
    expect(tabsFor(undefined)).toEqual(['en', 'ro']);
    expect(tabsFor({ ro: 'x' })).toEqual(['en', 'ro']);
    expect(tabsFor({ ro: 'x', ru: 'y' })).toEqual(['en', 'ro', 'ru']);
  });
});

describe('MultilingualInput', () => {
  it('saves all three languages after editing the Romanian tab', () => {
    const onChange = jest.fn();
    render(<MultilingualInput label="Headline" value={{ en: 'Hi', ro: 'Salut', ru: 'Привет' }} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'RO' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Bună' } });
    expect(onChange).toHaveBeenLastCalledWith({ en: 'Hi', ro: 'Bună', ru: 'Привет' });
  });

  it('shows and edits a language beyond en/ro', () => {
    const onChange = jest.fn();
    render(<MultilingualInput label="Headline" value={{ ro: 'Salut', ru: 'Привет' }} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'RU' }));
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('Привет');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Здравствуйте' } });
    expect(onChange).toHaveBeenLastCalledWith({ ro: 'Salut', ru: 'Здравствуйте' });
  });
});
