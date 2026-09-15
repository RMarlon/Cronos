const date = document.querySelector('.date');
const hours = document.querySelector('.hours');
const day = document.querySelector('.day');
const km = document.querySelector('.km-H');

//buttons
const btnStart = document.querySelector('.btn-start');
const btnStopGo = document.querySelector('.btn-stop-go');
const btnFinally = document.querySelector('.btn-finally');
const btnClearHistory = document.querySelector('btn-clear-history');
const btnDelete = document.querySelector('.btn-delete');


const weekOfDay = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado']

const dateDay = () =>{
    let timeNow = new Date();  //this is a function get the date and hours

    let newDay = timeNow.getDay(); //get day
    let newMonth = timeNow.getMonth(); //get month
    let newYear = timeNow.getFullYear(); //get year

    let hourNow = timeNow.getHours(); //get hours
    let minute = timeNow.getMinutes(); //get minute
    let second = timeNow.getSeconds(); //get second

    let newDayWeek = weekOfDay[newDay];  //get day of week

    date.innerHTML = `${zeroInsert(newDay)}/${zeroInsert(newMonth)}/${newYear}`; //insert in the document html, the day, month and year
    hours.innerHTML = `${zeroInsert(hourNow)}:${zeroInsert(minute)}:${zeroInsert(second)}`;  //insert in the document html, the hours, minute and seconds
    day.innerHTML = `${newDayWeek}`; //insert in the document html, the day of week
}

const zeroInsert = (time) =>{  //insert the zero before
    if(time < 10){
        return '0' + time;
    }
    else{
        return time;
    }
}

setInterval(dateDay, 1000);
dateDay();