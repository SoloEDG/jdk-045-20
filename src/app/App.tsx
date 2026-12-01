import { Aperture, FlaskConical, Frame, Layers3, LibraryBig } from 'lucide-react'
import { MaterialShelf } from '../features/materials'
import { LayoutControls, PaperCanvas } from '../features/layout'
import { ExposureDesk } from '../features/exposure'
import { DevelopedCanvas, RinseDesk } from '../features/rinse'
import { CollectionShelf } from '../features/collection'
import { RehearsalBench } from '../features/compensation'
import { paperSize } from '../shared/paper'
import { useDarkroom } from './useDarkroom'

export function App() {
  const room = useDarkroom()
  const showing = room.showPrint && room.sheet
  const format = paperSize(showing ? showing.plate.format : room.plate.format)
  const status = room.exposure.timer.phase === 'running' ? '曝光中'
    : room.exposure.timer.phase === 'paused' ? '曝光已暂停'
    : room.rinse.running ? '显影中' : showing ? room.rinse.progress === 1 ? '已显影' : '待冲洗' : '排版中'

  return <>
    <header className="masthead">
      <div className="brand"><Aperture size={26}/><span>日光印相室</span></div>
      <nav aria-label="工作区"><a href="#workbench" className="on"><Frame size={15}/>印相台</a><a href="#collection"><LibraryBig size={15}/>作品册</a></nav>
      <span className="lab-label"><FlaskConical size={15}/> CYANOTYPE STUDIO</span>
    </header>
    <main>
      <div className="work-title" id="workbench">
        <h1>蓝晒暗房</h1><span className="status" role="status">{status}</span>
      </div>
      <div className="workbench">
        <MaterialShelf add={room.add} disabled={room.locked}/>
        <section className="paper-station" aria-labelledby="paper-title">
          <div className="panel-heading"><span className="sequence">02</span><h2 id="paper-title">感光纸</h2><span className="paper-size">{format.millimeters}</span></div>
          <div className="view-tabs" aria-label="纸样视图">
            <button aria-pressed={!showing} onClick={() => room.setShowPrint(false)}><Layers3 size={14}/>布局</button>
            <button aria-pressed={Boolean(showing)} disabled={!room.sheet} onClick={() => room.setShowPrint(true)}><FlaskConical size={14}/>显影</button>
          </div>
          <div className="paper-bed">
            <div className={`paper-border ${format.label === '横幅' ? 'wide' : ''}`}>
              {showing ? <DevelopedCanvas sheet={showing} progress={room.rinse.progress}/>
                : <PaperCanvas plate={room.plate} selected={room.selected} locked={room.locked} select={room.select} edit={room.edit}/>}
            </div>
          </div>
          <div className="paper-caption">
            <span>{format.label} · {showing ? showing.plate.objects.length : room.plate.objects.length} 个物件</span>
            <span>{showing ? (showing.plan ? '补偿纸样 · 已排演' : '蓝晒纸样') : '接触印相版'}</span>
          </div>
        </section>
        <aside className="bench-controls" aria-label="暗房控制">
          <ExposureDesk seconds={room.seconds} intensity={room.intensity} timer={room.exposure.timer} locked={room.locked}
            setSeconds={room.setSeconds} setIntensity={room.setIntensity} start={room.expose} pause={room.exposure.pause} resume={room.exposure.resume}/>
          <RinseDesk available={Boolean(room.sheet)} running={room.rinse.running} progress={room.rinse.progress} start={() => {
            room.setShowPrint(true)
            room.rinse.start()
          }}/>
          <div className="layout-section">
            <h2>纸面设置</h2>
            <LayoutControls plate={room.plate} selected={room.selected} locked={room.locked} select={id => {
              room.select(id || null)
              room.setShowPrint(false)
            }} format={format => {
              room.format(format)
              room.setShowPrint(false)
            }} change={room.edit} reorder={room.reorder} remove={room.remove}/>
          </div>
        </aside>
        <RehearsalBench api={room.rehearsal} sheet={room.base} paperLabel={showing ? `${format.label} · 排演中` : `${format.label} · 待排演`} locked={room.locked}
          commit={() => room.commitRehearsal()} note={room.note}/>
        <CollectionShelf prints={room.collection.prints} compared={room.collection.compared} ready={room.rinse.progress === 1} locked={room.active}
          error={room.collection.error} save={room.save} remove={room.collection.remove} compare={room.collection.compare}
          restore={(recipe, plan) => room.restore(recipe, plan)}
          link={(original, compensation) => room.collection.link(original, compensation)}/>
      </div>
    </main>
  </>
}
