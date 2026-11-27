import { Accordion, Accordions } from 'fumadocs-ui/components/accordion'
import { File, Files, Folder } from 'fumadocs-ui/components/files'
import { ImageZoom } from 'fumadocs-ui/components/image-zoom'
import { Step, Steps } from 'fumadocs-ui/components/steps'
import { Tab, Tabs, TabsContent, TabsList, TabsTrigger } from 'fumadocs-ui/components/tabs'
import { TypeTable } from 'fumadocs-ui/components/type-table'
import defaultMdxComponents from 'fumadocs-ui/mdx'
import { icons } from 'lucide-react'
import type { MDXComponents } from 'mdx/types'
import type { ComponentProps } from 'react'
import { APPS, SERVICES } from '@/lib/brands'
import { FIGURES } from './figures'
import { GestureCap, Gestures, Lens, LensFlow } from './lens'
import { Logo, LogoCloud } from './logo-cloud'
import { Shot, Shots } from './shot'
import { SobaMark } from './soba-mark'
import { TgChat, TgMessage } from './telegram'

/** The eight apps Sōba connects, as the endless row. */
function Apps() {
  return <LogoCloud brands={APPS} seconds={40} />
}

/** Everything Sōba is built with, as the endless row. */
function Services() {
  return <LogoCloud brands={SERVICES} seconds={40} />
}

/** A lucide icon by name, so .mdx files can write `icon={<Icon name="Glasses" />}` without imports. */
function Icon({ name, ...props }: { name: keyof typeof icons } & ComponentProps<'svg'>) {
  const Glyph = icons[name]
  // A name lucide doesn't have renders nothing rather than breaking the page.
  return Glyph ? <Glyph {...props} /> : null
}

export function getMDXComponents(components?: MDXComponents) {
  return {
    ...defaultMdxComponents,
    img: (props: ComponentProps<'img'>) => <ImageZoom {...(props as ComponentProps<typeof ImageZoom>)} />,
    Accordion,
    Accordions,
    Files,
    Folder,
    File,
    Step,
    Steps,
    Tab,
    Tabs,
    TabsList,
    TabsTrigger,
    TabsContent,
    TypeTable,
    Apps,
    Services,
    Logo,
    LogoCloud,
    SobaMark,
    Lens,
    LensFlow,
    Gestures,
    GestureCap,
    Shot,
    Shots,
    Icon,
    TgChat,
    TgMessage,
    ...FIGURES,
    ...components,
  } satisfies MDXComponents
}

export const useMDXComponents = getMDXComponents

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>
}
