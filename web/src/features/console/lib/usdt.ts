/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/

/**
 * epusdt networks the console offers (setting.UsdtSupportedNetworks). epusdt
 * calls BSC "binance". `feeKey` is a rough, unitless guide to what a customer
 * pays the chain to send USDT; it is an i18n key.
 */
export const USDT_NETWORKS: Record<
  string,
  { label: string; standard: string; feeKey: string }
> = {
  tron: {
    label: 'TRON',
    standard: 'TRC20',
    feeKey: 'Most common; higher network fee',
  },
  binance: { label: 'BSC', standard: 'BEP20', feeKey: 'Low network fee' },
  polygon: { label: 'Polygon', standard: 'PoS', feeKey: 'Very low network fee' },
  plasma: { label: 'Plasma', standard: 'Plasma', feeKey: 'Lowest network fee' },
}

export function usdtNetworkLabel(network: string): string {
  return USDT_NETWORKS[network]?.label ?? network.toUpperCase()
}

/** Prefix of the payment method of USDT orders (`usdt_tron`, …). */
const USDT_METHOD_PREFIX = 'usdt_'

/**
 * The network of a top-up record's payment method, or null when the record
 * is not a USDT top-up.
 */
export function usdtNetworkOfMethod(method: string): string | null {
  if (!method.startsWith(USDT_METHOD_PREFIX)) return null
  return method.slice(USDT_METHOD_PREFIX.length)
}

/** Preset credits on the crypto page when the admin set none above the minimum. */
export const DEFAULT_USDT_PRESETS = [50, 100, 200, 500, 1000, 2000]

/** Presets from `amount_options` at or above the minimum, else the defaults. */
export function usdtPresets(options: number[] | undefined, min: number) {
  const usable = (options ?? []).filter((value) => value >= min)
  if (usable.length > 0) return usable
  return DEFAULT_USDT_PRESETS.filter((value) => value >= min)
}
